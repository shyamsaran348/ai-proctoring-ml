from django.http import JsonResponse, StreamingHttpResponse
import base64
from django.core.files.base import ContentFile

from django.shortcuts import render, redirect, get_object_or_404
from django.contrib.auth.models import User
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.hashers import make_password
from django.contrib.auth.decorators import login_required
from django.views import View

from django.conf import settings
from rest_framework import status
from rest_framework import viewsets, status
from rest_framework.decorators import action, api_view, parser_classes, permission_classes, authentication_classes
from rest_framework.parsers import JSONParser, MultiPartParser, FormParser
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated, IsAdminUser
from rest_framework.views import APIView
from rest_framework.authentication import SessionAuthentication
from .models import UserProfile
import json
import itertools
import time
import uuid
import subprocess
import tempfile
import os
import sys
import threading
from django.utils import timezone
from django.db import IntegrityError, models, transaction



class NoCSRFSessionAuthentication(SessionAuthentication):
    """
    Custom authentication class that doesn't enforce CSRF for API endpoints
    """
    def enforce_csrf(self, request):
        return  # Skip CSRF enforcement

from rest_framework.permissions import BasePermission, SAFE_METHODS


def acting_student_id(request, provided=None):
    """
    Whose identity a request acts as. A student always acts as themselves (any
    client-supplied student_id is ignored); only faculty may name another student.
    Returns None for anonymous requests.
    """
    user = getattr(request, 'user', None)
    if not user or not user.is_authenticated:
        return None
    if user.is_staff and provided:
        return provided
    return user.username


class IsStaffOrReadOnly(BasePermission):
    """
    Reads are open; writes require a faculty (staff) account. A viewset can list
    `student_write_actions` (e.g. 'start_exam') that any caller may POST to.
    """
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        if getattr(view, 'action', None) in getattr(view, 'student_write_actions', ()):
            return bool(request.user and request.user.is_authenticated)
        return bool(request.user and request.user.is_authenticated and request.user.is_staff)


from .models import Problem, TestCase, ExamSession, Submission, TestResult, Language, ProctoringRecord, MCQQuestion, MCQSubmission, Contest, EssaySubmission


from .serializers import (
    ProblemSerializer, TestCaseSerializer, ExamSessionSerializer,
    SubmissionSerializer, CodeExecutionSerializer, CodeExecutionResponseSerializer,
    RegisterSerializer, MCQQuestionSerializer, ContestSerializer, EssaySubmissionSerializer
)

from .services.capture_reference import capture_reference_image
from .services.generate_embedding import generate_and_store_embedding
from .services.verify_identity import verify_identity
# from .services.proctoring_system import ProctoringSystem <-- DEPRECATED
from .services.ml_adapter import MLProctoringAdapter as ProctoringSystem # Adapter Pattern

PROCTORING_INSTANCES = {}
VERIFICATION_STATUS = {}
LAST_CLEANUP = 0

def cleanup_stale_sessions():
    global LAST_CLEANUP
    now = time.time()
    if now - LAST_CLEANUP < 60: # Only run once per minute
        return
    
    LAST_CLEANUP = now
    stale_ids = []
    for sid, proctor in PROCTORING_INSTANCES.items():
        # Check if the proctor has a last_update timestamp
        status = getattr(proctor, 'latest_status', {})
        last_upd = status.get('last_update', 0)
        if now - last_upd > 600: # 10 minutes
            stale_ids.append(sid)
    
    for sid in stale_ids:
        print(f"[Cleanup] Removing stale proctoring session: {sid}")
        PROCTORING_INSTANCES.pop(sid, None)

def _safe_json_loads(s, fallback):

    if s is None:
        return fallback
    if isinstance(s, (list, dict, int, float, bool)):
        return s
    try:
        return json.loads(s)
    except Exception:
        return fallback


def _same_result(actual, expected):
    """Compare a program's result with the expected answer on the server.

    The expected answer is never written into the program that runs the student's code,
    so that code cannot read it or tamper with the comparison.
    """
    return json.dumps(actual, sort_keys=True) == json.dumps(expected, sort_keys=True)


def _parse_result_line(stdout, marker):
    """Return the JSON payload of the last line that starts with `marker`, or None."""
    for line in reversed(stdout.strip().splitlines()):
        if line.startswith(marker):
            return json.loads(line[len(marker):])
    return None


class CodeExecutionView(View):
    @method_decorator(csrf_exempt)
    def dispatch(self, *args, **kwargs):
        return super().dispatch(*args, **kwargs)

    def post(self, request):
        # Executes submitted code on the server: never allow anonymous callers.
        if not request.user.is_authenticated:
            return JsonResponse({'error': 'Login required'}, status=403)
        try:
            data = json.loads(request.body)
            code = data.get('code', '')
            language = data.get('language', 'javascript')
            test_cases = data.get('test_cases', [])

            if not code:
                return JsonResponse({'error': 'Code is required'}, status=400)

            results = self.execute_code(code, language, test_cases)
            return JsonResponse({'success': True, 'results': results, 'execution_time': 0.1})
        except Exception as e:
            return JsonResponse({'error': str(e)}, status=500)

    def execute_code(self, code, language, test_cases):
        # Static Analysis Security Guard to prevent malicious system calls (RCE)
        dangerous_keywords = [
            'subprocess', 'os.system', 'os.popen', 'os.spawn', 'os.exec', 'os.fork',
            'shutil.', 'sys.modules', 'importlib', 'tempfile', 'ctypes',
            'system(', 'popen(', 'spawn(', 'fork(', 'exec(', 'eval(', 'execfile(',
            'child_process', 'require("fs")', "require('fs')", 'require("child_process")', "require('child_process')",
            'process.exit', 'process.kill', 'java.lang.Runtime', 'ProcessBuilder', 'FileInputStream', 'FileOutputStream'
        ]
        for kw in dangerous_keywords:
            if kw in code:
                return [{
                    'name': 'Security Check',
                    'input': '',
                    'expected': '',
                    'actual': None,
                    'passed': False,
                    'success': False,
                    'error': f"Security Blocked: Restricted system call identifier '{kw}' detected."
                }]

        lang = language.lower()
        if lang in ('javascript', 'js', 'node'):
            return self.execute_javascript(code, test_cases)
        elif lang in ('python', 'py', 'python3'):
            return self.execute_python(code, test_cases)
        elif lang in ('cpp', 'c++', 'c'):
            return self.execute_cpp(code, test_cases)
        elif lang in ('java',):
            return self.execute_java(code, test_cases)
        # default to JS
        return self.execute_javascript(code, test_cases)

    def execute_cpp(self, code, test_cases):
        results = []
        for tc in test_cases:
            try:
                test_input = _safe_json_loads(tc.get('input_data', tc.get('input')), [])
                expected = _safe_json_loads(tc.get('expected_output', tc.get('expected')), None)
                
                def py_to_cpp_type(val):
                    if isinstance(val, bool):
                        return "bool"
                    elif isinstance(val, int):
                        return "int"
                    elif isinstance(val, float):
                        return "double"
                    elif isinstance(val, str):
                        return "string"
                    elif isinstance(val, list):
                        if not val:
                            return "vector<int>"
                        inner = py_to_cpp_type(val[0])
                        return f"vector<{inner}>"
                    return "auto"

                def py_to_cpp_literal(val):
                    if isinstance(val, bool):
                        return "true" if val else "false"
                    elif isinstance(val, str):
                        return f'"{val}"'
                    elif isinstance(val, list):
                        inner = ", ".join(py_to_cpp_literal(x) for x in val)
                        return f"{{{inner}}}"
                    return str(val)

                arg_decls = []
                arg_names = []
                for i, arg in enumerate(test_input):
                    arg_type = py_to_cpp_type(arg)
                    arg_lit = py_to_cpp_literal(arg)
                    arg_decls.append(f"{arg_type} arg{i} = {arg_lit};")
                    arg_names.append(f"arg{i}")

                wrapped_code = f"""
#include <iostream>
#include <vector>
#include <string>
#include <sstream>

using namespace std;

{code}

template<typename T>
void print_cpp(const T& val) {{
    cout << val;
}}
void print_cpp(const bool& val) {{
    cout << (val ? "true" : "false");
}}
void print_cpp(const string& val) {{
    cout << "\\"" << val << "\\"";
}}
template<typename T>
void print_cpp(const vector<T>& val) {{
    cout << "[";
    for (size_t i = 0; i < val.size(); ++i) {{
        print_cpp(val[i]);
        if (i + 1 < val.size()) cout << ", ";
    }}
    cout << "]";
}}

int main() {{
    try {{
        {chr(10).join(arg_decls)}
        auto out = solve({", ".join(arg_names)});
        cout << "\\n---RESULT---VALUE---\\n";
        print_cpp(out);
        cout << "\\n";
    }} catch (const exception& e) {{
        cerr << "EXCEPTION: " << e.what() << "\\n";
        return 1;
    }}
    return 0;
}}
"""
                with tempfile.NamedTemporaryFile(mode='w', suffix='.cpp', delete=False) as f:
                    f.write(wrapped_code)
                    temp_src = f.name
                
                temp_exe = temp_src.replace('.cpp', '.exe')
                
                compile_res = subprocess.run(['g++', '-std=c++17', '-o', temp_exe, temp_src], capture_output=True, text=True)
                if compile_res.returncode != 0:
                    results.append({
                        'name': tc.get('name', 'Test'), 'input': test_input, 'expected': expected,
                        'actual': None, 'passed': False, 'error': f"Compilation Error:\\n{compile_res.stderr.strip()}"
                    })
                    if os.path.exists(temp_src): os.unlink(temp_src)
                    continue
                
                result = subprocess.run([temp_exe], capture_output=True, text=True, timeout=5)
                
                if os.path.exists(temp_src): os.unlink(temp_src)
                if os.path.exists(temp_exe): os.unlink(temp_exe)
                
                if result.returncode == 0:
                    output_lines = result.stdout.split('---RESULT---VALUE---')
                    if len(output_lines) > 1:
                        actual_str = output_lines[1].strip()
                        passed = False
                        actual_val = None
                        if isinstance(expected, bool):
                            actual_val = (actual_str.lower() == 'true')
                            passed = (actual_val == expected)
                        elif isinstance(expected, list):
                            try:
                                actual_val = json.loads(actual_str)
                                passed = (json.dumps(actual_val) == json.dumps(expected))
                            except Exception:
                                passed = (actual_str == str(expected))
                        else:
                            try:
                                if isinstance(expected, int):
                                    actual_val = int(actual_str)
                                elif isinstance(expected, float):
                                    actual_val = float(actual_str)
                                passed = (actual_val == expected)
                            except Exception:
                                if actual_str.startswith('"') and actual_str.endswith('"'):
                                    actual_val = actual_str[1:-1]
                                else:
                                    actual_val = actual_str
                                passed = (str(actual_val) == str(expected))
                        
                        results.append({
                            'name': tc.get('name', 'Test'), 'input': test_input, 'expected': expected,
                            'actual': actual_val if actual_val is not None else actual_str, 'passed': passed, 'error': None
                        })
                    else:
                        results.append({
                            'name': tc.get('name', 'Test'), 'input': test_input, 'expected': expected,
                            'actual': result.stdout.strip(), 'passed': False, 'error': 'Marker not found in stdout'
                        })
                else:
                    results.append({
                        'name': tc.get('name', 'Test'), 'input': test_input, 'expected': expected,
                        'actual': None, 'passed': False, 'error': result.stderr.strip()
                    })
            except subprocess.TimeoutExpired:
                results.append({'name': tc.get('name', 'Test'), 'input': test_input, 'expected': expected,
                                'actual': None, 'passed': False, 'error': 'Execution timeout'})
            except Exception as e:
                results.append({'name': tc.get('name', 'Test'), 'input': test_input, 'expected': expected,
                                'actual': None, 'passed': False, 'error': str(e)})
        return results

    def execute_java(self, code, test_cases):
        results = []
        for tc in test_cases:
            try:
                test_input = _safe_json_loads(tc.get('input_data', tc.get('input')), [])
                expected = _safe_json_loads(tc.get('expected_output', tc.get('expected')), None)
                
                def py_to_java_type(val):
                    if isinstance(val, bool):
                        return "boolean"
                    elif isinstance(val, int):
                        return "int"
                    elif isinstance(val, float):
                        return "double"
                    elif isinstance(val, str):
                        return "String"
                    elif isinstance(val, list):
                        if not val:
                            return "List<Integer>"
                        inner = py_to_java_type(val[0])
                        boxed = {
                            "boolean": "Boolean",
                            "int": "Integer",
                            "double": "Double",
                            "String": "String"
                        }.get(inner, inner)
                        return f"List<{boxed}>"
                    return "Object"

                def py_to_java_literal(val):
                    if isinstance(val, bool):
                        return "true" if val else "false"
                    elif isinstance(val, str):
                        return f'"{val}"'
                    elif isinstance(val, list):
                        inner = ", ".join(py_to_java_literal(x) for x in val)
                        return f"Arrays.asList({inner})"
                    return str(val)

                arg_decls = []
                arg_names = []
                for i, arg in enumerate(test_input):
                    arg_type = py_to_java_type(arg)
                    arg_lit = py_to_java_literal(arg)
                    arg_decls.append(f"{arg_type} arg{i} = {arg_lit};")
                    arg_names.append(f"arg{i}")

                clean_code = code.strip()
                if clean_code.endswith('}'):
                    body = clean_code[:-1]
                else:
                    body = clean_code
                
                wrapped_code = f"""
import java.util.*;

{body}

    // --- WRAPPER ADDITIONS ---
    public static void printJava(Object val) {{
        if (val instanceof Boolean) {{
            System.out.print(val);
        }} else if (val instanceof String) {{
            System.out.print("\\"" + val + "\\"");
        }} else if (val instanceof List) {{
            List<?> list = (List<?>) val;
            System.out.print("[");
            for (int i = 0; i < list.size(); i++) {{
                printJava(list.get(i));
                if (i + 1 < list.size()) System.out.print(", ");
            }}
            System.out.print("]");
        }} else if (val instanceof int[]) {{
            int[] arr = (int[]) val;
            System.out.print("[");
            for (int i = 0; i < arr.length; i++) {{
                System.out.print(arr[i]);
                if (i + 1 < arr.length) System.out.print(", ");
            }}
            System.out.print("]");
        }} else if (val instanceof double[]) {{
            double[] arr = (double[]) val;
            System.out.print("[");
            for (int i = 0; i < arr.length; i++) {{
                System.out.print(arr[i]);
                if (i + 1 < arr.length) System.out.print(", ");
            }}
            System.out.print("]");
        }} else {{
            System.out.print(val);
        }}
    }}

    public static void main(String[] args) {{
        try {{
            Solution solver = new Solution();
            {chr(10).join(arg_decls)}
            Object out = solver.solve({", ".join(arg_names)});
            System.out.println("---RESULT---VALUE---");
            printJava(out);
            System.out.println();
        }} catch (Exception e) {{
            System.err.println("EXCEPTION: " + e.getMessage());
            System.exit(1);
        }}
    }}
}}
"""
                temp_dir = tempfile.mkdtemp()
                temp_src = os.path.join(temp_dir, 'Solution.java')
                with open(temp_src, 'w') as f:
                    f.write(wrapped_code)
                
                compile_res = subprocess.run(['javac', 'Solution.java'], cwd=temp_dir, capture_output=True, text=True)
                if compile_res.returncode != 0:
                    results.append({
                        'name': tc.get('name', 'Test'), 'input': test_input, 'expected': expected,
                        'actual': None, 'passed': False, 'error': f"Compilation Error:\\n{compile_res.stderr.strip()}"
                    })
                    import shutil
                    shutil.rmtree(temp_dir)
                    continue
                
                result = subprocess.run(['java', 'Solution'], cwd=temp_dir, capture_output=True, text=True, timeout=5)
                
                import shutil
                shutil.rmtree(temp_dir)
                
                if result.returncode == 0:
                    output_lines = result.stdout.split('---RESULT---VALUE---')
                    if len(output_lines) > 1:
                        actual_str = output_lines[1].strip()
                        passed = False
                        actual_val = None
                        if isinstance(expected, bool):
                            actual_val = (actual_str.lower() == 'true')
                            passed = (actual_val == expected)
                        elif isinstance(expected, list):
                            try:
                                actual_val = json.loads(actual_str)
                                passed = (json.dumps(actual_val) == json.dumps(expected))
                            except Exception:
                                passed = (actual_str == str(expected))
                        else:
                            try:
                                if isinstance(expected, int):
                                    actual_val = int(actual_str)
                                elif isinstance(expected, float):
                                    actual_val = float(actual_str)
                                passed = (actual_val == expected)
                            except Exception:
                                if actual_str.startswith('"') and actual_str.endswith('"'):
                                    actual_val = actual_str[1:-1]
                                else:
                                    actual_val = actual_str
                                passed = (str(actual_val) == str(expected))
                        
                        results.append({
                            'name': tc.get('name', 'Test'), 'input': test_input, 'expected': expected,
                            'actual': actual_val if actual_val is not None else actual_str, 'passed': passed, 'error': None
                        })
                    else:
                        results.append({
                            'name': tc.get('name', 'Test'), 'input': test_input, 'expected': expected,
                            'actual': result.stdout.strip(), 'passed': False, 'error': 'Marker not found in stdout'
                        })
                else:
                    results.append({
                        'name': tc.get('name', 'Test'), 'input': test_input, 'expected': expected,
                        'actual': None, 'passed': False, 'error': result.stderr.strip()
                    })
            except subprocess.TimeoutExpired:
                results.append({'name': tc.get('name', 'Test'), 'input': test_input, 'expected': expected,
                                'actual': None, 'passed': False, 'error': 'Execution timeout'})
            except Exception as e:
                results.append({'name': tc.get('name', 'Test'), 'input': test_input, 'expected': expected,
                                'actual': None, 'passed': False, 'error': str(e)})
        return results

    def execute_javascript(self, code, test_cases):
        results = []
        for tc in test_cases:
            try:
                test_input = _safe_json_loads(tc.get('input_data', tc.get('input')), [])
                expected = _safe_json_loads(tc.get('expected_output', tc.get('expected')), None)
                marker = f"__RESULT_{uuid.uuid4().hex}__"
                with tempfile.NamedTemporaryFile(mode='w', suffix='.js', delete=False) as f:
                    wrapped_code = f"""
{code}

const testInput = {json.dumps(test_input)};
(async () => {{
  try {{
    const out = (typeof solve === 'function') ? await solve(...testInput) : null;
    console.log({json.dumps(marker)} + JSON.stringify({{ success: true, result: out === undefined ? null : out }}));
  }} catch (error) {{
    console.log({json.dumps(marker)} + JSON.stringify({{ success: false, error: String(error) }}));
  }}
}})();
"""
                    f.write(wrapped_code)
                    temp_file = f.name

                result = subprocess.run(['node', temp_file], capture_output=True, text=True, timeout=10)
                if result.returncode == 0:
                    try:
                        output = _parse_result_line(result.stdout, marker)
                        if output is None:
                            raise json.JSONDecodeError('no result line', result.stdout, 0)
                        ok = bool(output.get('success'))
                        results.append({
                            'name': tc.get('name', 'Test'),
                            'input': test_input, 'expected': expected,
                            'actual': output.get('result'),
                            'passed': ok and _same_result(output.get('result'), expected),
                            'error': output.get('error')
                        })
                    except json.JSONDecodeError:
                        results.append({'name': tc.get('name', 'Test'), 'input': test_input,
                                        'expected': expected, 'actual': result.stdout.strip(),
                                        'passed': False, 'error': 'Invalid output format'})
                else:
                    results.append({'name': tc.get('name', 'Test'), 'input': test_input,
                                    'expected': expected, 'actual': None,
                                    'passed': False, 'error': result.stderr.strip()})
                os.unlink(temp_file)
            except subprocess.TimeoutExpired:
                results.append({'name': tc.get('name', 'Test'), 'input': test_input,
                                'expected': expected, 'actual': None, 'passed': False,
                                'error': 'Execution timeout'})
            except Exception as e:
                results.append({'name': tc.get('name', 'Test'), 'input': test_input,
                                'expected': expected, 'actual': None, 'passed': False, 'error': str(e)})
        return results

    def execute_python(self, code, test_cases):
        results = []
        for tc in test_cases:
            try:
                test_input = _safe_json_loads(tc.get('input_data', tc.get('input')), [])
                expected = _safe_json_loads(tc.get('expected_output', tc.get('expected')), None)
                marker = f"__RESULT_{uuid.uuid4().hex}__"
                with tempfile.NamedTemporaryFile(mode='w', suffix='.py', delete=False) as f:
                    wrapped_code = f"""
{code}

import json
test_input = json.loads({json.dumps(json.dumps(test_input))})
try:
    out = solve(*test_input) if 'solve' in globals() else None
    print({marker!r} + json.dumps({{"success": True, "result": out}}))
except Exception as e:
    print({marker!r} + json.dumps({{"success": False, "error": str(e)}}))
"""
                    f.write(wrapped_code)
                    temp_file = f.name

                result = subprocess.run([sys.executable, '-I', temp_file], capture_output=True, text=True, timeout=10)
                if result.returncode == 0:
                    try:
                        output = _parse_result_line(result.stdout, marker)
                        if output is None:
                            raise json.JSONDecodeError('no result line', result.stdout, 0)
                        ok = bool(output.get('success'))
                        results.append({
                            'name': tc.get('name', 'Test'),
                            'input': test_input, 'expected': expected,
                            'actual': output.get('result'),
                            'passed': ok and _same_result(output.get('result'), expected),
                            'error': output.get('error')
                        })
                    except json.JSONDecodeError:
                        results.append({'name': tc.get('name', 'Test'), 'input': test_input,
                                        'expected': expected, 'actual': result.stdout.strip(),
                                        'passed': False, 'error': 'Invalid output format'})
                else:
                    results.append({'name': tc.get('name', 'Test'), 'input': test_input,
                                    'expected': expected, 'actual': None,
                                    'passed': False, 'error': result.stderr.strip()})
                os.unlink(temp_file)
            except subprocess.TimeoutExpired:
                results.append({'name': tc.get('name', 'Test'), 'input': test_input,
                                'expected': expected, 'actual': None, 'passed': False,
                                'error': 'Execution timeout'})
            except Exception as e:
                results.append({'name': tc.get('name', 'Test'), 'input': test_input,
                                'expected': expected, 'actual': None, 'passed': False, 'error': str(e)})
        return results


# For SSE throttling
LAST_ALERT_TIME = {} # {session_id: timestamp}

def proctoring_pulse(request):
    """
    SSE stream providing real-time risk alerts for faculty.
    Yields data when risk_score > 0.7 for an active session.

    Implemented as a plain Django view (not DRF @api_view): browsers' EventSource
    sends `Accept: text/event-stream`, which DRF's JSON-only content negotiation
    would reject with 406 Not Acceptable.
    """
    if not (request.user.is_authenticated and request.user.is_staff):
        return JsonResponse({'error': 'Unauthorized'}, status=403)

    def event_generator():
        # Tell the client to open immediately and how long to wait before reconnecting
        yield "retry: 5000\n\n"
        while True:
            # Check all active sessions
            alerts = []
            now = time.time()

            for sid, adapter in list(PROCTORING_INSTANCES.items()):
                status = adapter.latest_status
                risk = status.get('risk_score', 0)
                
                if risk > 0.7:
                    # Throttle: 1 alert per 5s per session (Phase 20)
                    last_time = LAST_ALERT_TIME.get(sid, 0)
                    if now - last_time > 5:
                        alerts.append({
                            'session_id': sid,
                            'student': status.get('student_id', 'Unknown'),
                            'risk': round(float(risk), 4),
                            'primary_violation': status.get('violation_type', 'Suspicious Behavior'),
                            'metrics': {
                                'sim': status.get('uc1_identity_sim', 0),
                                'presence': status.get('uc3_presence', 0.5),
                                'audio': status.get('uc6_audio', 0.5),
                                'drift': status.get('uc4_drift', 0),
                                'gaze': status.get('gam_gaze', 0.5),
                                'hgdm': status.get('hgdm_prob', 0.5)
                            }
                        })
                        LAST_ALERT_TIME[sid] = now
            
            if alerts:
                # Yield JSON SSE format
                yield f"event: risk_alert\ndata: {json.dumps(alerts)}\n\n"
            else:
                # Heartbeat to keep connection alive
                yield ": heartbeat\n\n"
                
            time.sleep(2) # Pulse every 2 seconds

    response = StreamingHttpResponse(event_generator(), content_type='text/event-stream')
    response['Cache-Control'] = 'no-cache'
    response['X-Accel-Buffering'] = 'no'
    return response


@api_view(['GET', 'HEAD'])
@permission_classes([AllowAny])
def health_check(request):
    """Lightweight connectivity probe used by the pre-flight check."""
    return Response({'status': 'ok', 'time': time.time()})


@api_view(['GET'])
def list_users(request):
    """Faculty-only list of student accounts (used for exam enrollment)."""
    if not (request.user.is_authenticated and request.user.is_staff):
        return Response({'error': 'Unauthorized'}, status=403)
    users = User.objects.filter(is_staff=False).order_by('username').values('id', 'username', 'email', 'first_name', 'last_name', 'is_staff')
    return Response(list(users))


@api_view(['GET'])
def list_proctoring_records(request):
    """Faculty-only feed of flagged proctoring records (violation gallery)."""
    if not (request.user.is_authenticated and request.user.is_staff):
        return Response({'error': 'Unauthorized'}, status=403)
    records = (
        ProctoringRecord.objects
        .select_related('session__student')
        .exclude(violation_type='identity_verified')
        .order_by('-timestamp')[:100]
    )
    data = []
    for r in records:
        student = r.session.student
        data.append({
            'id': r.id,
            'session_id': r.session.session_id,
            'student_name': student.username if student else 'Unknown',
            'violation_type': r.violation_type,
            'risk_score': float(r.risk_score or 0.0),
            'created_at': r.timestamp.isoformat(),
            'snapshot_url': r.frame_path or None,
        })
    return Response(data)


def in_progress_sessions():
    """Exam sessions that are genuinely in progress, as (session, proctor, seconds_left, is_live).

    A session row stays status='active' until it is submitted, so abandoned sessions
    (time expired, nothing streaming, not paused) would otherwise count forever. Both the
    live-sessions list and the dashboard counter use this, so they always agree.
    """
    now = time.time()
    sessions = (
        ExamSession.objects.filter(status='active', student__isnull=False)
        .select_related('student', 'contest')
        .order_by('-start_time')
    )
    for sess in sessions:
        proctor = PROCTORING_INSTANCES.get(sess.session_id)
        last_update = proctor.latest_status.get('last_update') if proctor else None
        seconds_left = sess.seconds_left()
        is_live = bool(proctor and last_update and now - last_update < 10)
        if seconds_left == 0 and not is_live and not sess.is_paused:
            continue  # time expired and nothing streaming: abandoned session, not "in progress"
        yield sess, proctor, seconds_left, is_live


@api_view(['GET'])
def list_active_sessions(request):
    """Faculty-only overview of in-progress exam sessions with live proctoring state."""
    if not (request.user.is_authenticated and request.user.is_staff):
        return Response({'error': 'Unauthorized'}, status=403)
    data = []
    for sess, proctor, seconds_left, is_live in itertools.islice(in_progress_sessions(), 200):
        live = proctor.latest_status if proctor else {}
        violation = live.get('violation_type')
        data.append({
            'session_id': sess.session_id,
            'student': sess.student.username,
            'contest': sess.contest.title if sess.contest else None,
            'started_at': sess.start_time.isoformat() if sess.start_time else None,
            'seconds_left': seconds_left,
            'paused': sess.is_paused,
            'proctoring': bool(proctor),
            # "live" = a frame was analysed within the last 10 s
            'live': is_live,
            'risk': float(live.get('risk_score', 0.0)) if proctor else None,
            'violation': violation if violation and violation != 'SAFE' else None,
            'tab_switches': sess.tab_switches,
            'copy_paste_attempts': sess.copy_paste_attempts,
        })
    return Response(data)


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def logout_view(request):
    """Destroy the Django session cookie."""
    logout(request)
    return Response({'ok': True})


class ProblemViewSet(viewsets.ModelViewSet):

    queryset = Problem.objects.all()
    serializer_class = ProblemSerializer
    permission_classes = [IsStaffOrReadOnly]
    student_write_actions = ('start_exam',)
    authentication_classes = [NoCSRFSessionAuthentication]

    def destroy(self, request, *args, **kwargs):
        problem = self.get_object()
        # Deleting cascades to student submissions/grades; refuse once anyone has answered.
        if problem.submissions.exists():
            return Response({'error': 'This problem has student submissions and cannot be deleted.'}, status=409)
        return super().destroy(request, *args, **kwargs)

    def get_queryset(self):
        if self.request.user.is_staff:
            return Problem.objects.all()
        return Problem.objects.filter(is_active=True)

    
    def list(self, request, *args, **kwargs):
        """Override list to include completion status for each problem"""
        response = super().list(request, *args, **kwargs)
        student_id = acting_student_id(request, request.query_params.get('student_id'))
        
        if student_id:
            user = User.objects.filter(username=student_id).first()
            if user:
                # Get all completed sessions for this user
                completed_problem_ids = set()
                completed_sessions = ExamSession.objects.filter(
                    status='completed',
                    is_submitted=True
                )
                for session in completed_sessions:
                    if session.submissions.filter(user=user).exists():
                        if session.problem:
                            completed_problem_ids.add(session.problem.id)
                
                # Add completion status to each problem
                for problem in response.data:
                    problem['is_completed'] = problem['id'] in completed_problem_ids
            else:
                for problem in response.data:
                    problem['is_completed'] = False
        else:
            for problem in response.data:
                problem['is_completed'] = False
        
        return response

    @action(detail=True, methods=['post'], permission_classes=[IsAuthenticated])
    def start_exam(self, request, pk=None):
        problem = get_object_or_404(Problem, pk=pk)
        student_id = acting_student_id(request, request.data.get('student_id'))
        if not student_id:
            return Response({'error': 'student_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Check if student has already completed this problem
        user = User.objects.filter(username=student_id).first()
        if user:
            completed_sessions = ExamSession.objects.filter(
                problem=problem,
                status='completed',
                is_submitted=True
            )
            # Check if any completed session belongs to this student (via submissions)
            for session in completed_sessions:
                if session.submissions.filter(user=user).exists():
                    return Response({
                        'error': 'You have already completed this exam',
                        'completed': True
                    }, status=status.HTTP_400_BAD_REQUEST)
        
        # Create session data for serializer
        
        session_data = {
            'problem_id': problem.id,
            'time_remaining': problem.time_limit_seconds * 60,  # Convert to seconds
            'status': 'active'
        }
        
        # Use serializer to create the session
        serializer = ExamSessionSerializer(data=session_data)
        if serializer.is_valid():
            session = serializer.save(
                session_id=str(uuid.uuid4()),
                contest=None  # No contest for practice problems
            )
            # Initialize verification status
            VERIFICATION_STATUS[session.session_id] = 'pending'

            # Run verification in background to avoid blocking HTTP
            # UPDATE: Verification moved to frontend (Webcam Capture)
            VERIFICATION_STATUS[session.session_id] = 'pending_frontend'
            
            data = ExamSessionSerializer(session).data
            data.update({'verification_status': 'pending_frontend'})
            return Response(data, status=status.HTTP_201_CREATED)
        else:
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

class MCQQuestionViewSet(viewsets.ModelViewSet):
    queryset = MCQQuestion.objects.all()
    serializer_class = MCQQuestionSerializer
    permission_classes = [IsStaffOrReadOnly]

    def destroy(self, request, *args, **kwargs):
        mcq = self.get_object()
        from .models import MCQSubmission
        # Deleting cascades to students' recorded answers; refuse once anyone has answered.
        if MCQSubmission.objects.filter(question=mcq).exists():
            return Response({'error': 'Students have answered this question; it cannot be deleted.'}, status=409)
        return super().destroy(request, *args, **kwargs)

    def get_serializer_class(self):
        # Only faculty may see `correct_option`; students get the answer-free serializer.
        user = self.request.user
        if user and user.is_authenticated and user.is_staff:
            return MCQQuestionSerializer
        from .serializers import MCQQuestionClientSerializer
        return MCQQuestionClientSerializer
    authentication_classes = [NoCSRFSessionAuthentication]

    def get_queryset(self):
        contest_id = self.request.query_params.get('contest_id')
        if contest_id:
            return MCQQuestion.objects.filter(contest_id=contest_id).order_by('order')
        return MCQQuestion.objects.all().order_by('-created_at')

    @action(detail=False, methods=['post'])
    def explain(self, request):
        """Faculty: suggest an explanation for a question's correct answer (not saved)."""
        if not request.user.is_staff:
            return Response({'error': 'Unauthorized'}, status=403)
        from .services import mcq_generator as gen
        text = str(request.data.get('question_text', '')).strip()
        options = request.data.get('options')
        correct = request.data.get('correct_option')
        if (not text or not isinstance(options, list) or len(options) < 2
                or not all(str(o).strip() for o in options)):
            return Response({'error': 'Write the question and its options first.'}, status=400)
        if isinstance(correct, bool) or not isinstance(correct, int) or not 0 <= correct < len(options):
            return Response({'error': 'Mark the correct option first.'}, status=400)
        if not gen.ai_configured():
            return Response({'code': 'ai_not_configured',
                             'error': 'AI explanations need a Gemini API key. Add GEMINI_API_KEY to '
                                      'django_backend/.env and restart the server.'}, status=503)
        try:
            explanation = gen.draft_explanation(question_text=text, options=[str(o) for o in options],
                                                correct_option=correct)
        except gen.GenerationError as e:
            return Response({'error': str(e)}, status=502)
        return Response({'explanation': explanation})


class ContestViewSet(viewsets.ModelViewSet):
    queryset = Contest.objects.all()
    serializer_class = ContestSerializer
    permission_classes = [IsStaffOrReadOnly]
    student_write_actions = ('start_exam',)
    authentication_classes = [NoCSRFSessionAuthentication]

    def get_queryset(self):
        user = self.request.user
        if not user or not user.is_authenticated:
            return Contest.objects.none()
            
        if user.is_staff:
            return Contest.objects.all().order_by('-start_time')
            
        # Standard students: return active contests they are participant in OR public contests
        from django.db.models import Q
        # Open exams the student may take, plus any exam they have already attempted
        # (so closed exams stay reachable for viewing their results).
        return Contest.objects.filter(
            (Q(status='active') & (Q(participants__user=user, participants__is_active=True) | Q(visibility='public')))
            | Q(exam_sessions__student=user)
        ).distinct().order_by('-start_time')

    def get_serializer_context(self):
        context = super().get_serializer_context()
        # The viewing student, so the serializer can report their own attempt status.
        context['viewer'] = self.request.user if self.request.user.is_authenticated else None
        return context

    def destroy(self, request, *args, **kwargs):
        contest = self.get_object()
        # Contest deletion cascades to every exam session, submission and grade in it.
        if contest.exam_sessions.exists():
            return Response({'error': 'This exam has student sessions. Close it instead of deleting it.'}, status=409)
        return super().destroy(request, *args, **kwargs)

    def perform_create(self, serializer):
        if not self.request.user.is_authenticated or not self.request.user.is_staff:
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied('Only faculty accounts can create assessments.')
        serializer.save(created_by=self.request.user)

    @action(detail=True, methods=['get'])
    def exam_designer(self, request, pk=None):
        """API for faculty to get all questions and which are currently in the contest"""
        if not request.user.is_staff:
             return Response({'error': 'Unauthorized'}, status=403)
             
        contest = self.get_object()
        from .models import Problem, MCQQuestion, ContestProblem
        from django.db.models import Q
        
        # 1. Fetch Global Bank
        all_problems = Problem.objects.all().values('id', 'title', 'difficulty')
        all_mcqs = MCQQuestion.objects.filter(Q(contest=contest) | Q(contest__isnull=True)).values('id', 'question_text', 'marks', 'order', 'contest_id')
        
        # 2. Fetch Current Assignments
        current_problems = ContestProblem.objects.filter(contest=contest).order_by('order').values('problem_id', 'order', 'time_limit_override')
        current_mcqs = MCQQuestion.objects.filter(contest=contest).order_by('order').values('id', 'order')

        return Response({
            'all_problems': list(all_problems),
            'all_mcqs': list(all_mcqs),
            'current_problems': list(current_problems),
            'current_mcqs': list(current_mcqs)
        })

    @action(detail=True, methods=['post'])
    def update_structure(self, request, pk=None):
        """Save new order and selection for a contest"""
        if not request.user.is_staff:
             return Response({'error': 'Unauthorized'}, status=403)
             
        contest = self.get_object()
        problems_data = request.data.get('problems', [])
        mcqs_data = request.data.get('mcqs', [])
        
        from .models import ContestProblem, MCQQuestion, Problem
        
        # 1. Update Problems
        ContestProblem.objects.filter(contest=contest).delete()
        for p in problems_data:
             prob = Problem.objects.get(id=p['id'])
             ContestProblem.objects.create(
                 contest=contest,
                 problem=prob,
                 order=p.get('order', 0),
                 time_limit_override=p.get('limit')
             )
             
        # 2. Update MCQs
        assigned_ids = [m['id'] for m in mcqs_data]
        MCQQuestion.objects.filter(contest=contest).exclude(id__in=assigned_ids).update(contest=None, order=0)
        
        for m in mcqs_data:
             MCQQuestion.objects.filter(id=m['id']).update(
                 contest=contest, 
                 order=m.get('order', 0)
             )
             
        return Response({'ok': True})

    @action(detail=True, methods=['post'])
    def start_exam(self, request, pk=None):
        """Start a secure proctored contest session for a student"""
        contest = self.get_object()
        student_id = acting_student_id(request, request.data.get('student_id'))
        if not student_id:
            return Response({'error': 'Login required'}, status=status.HTTP_403_FORBIDDEN)
            
        user = User.objects.filter(username=student_id).first() or User.objects.filter(email=student_id).first()
        if not user:
            return Response({'error': f'Student "{student_id}" not found'}, status=status.HTTP_404_NOT_FOUND)
            
        if contest.status != 'active':
            return Response({'error': 'This exam is closed.'}, status=status.HTTP_403_FORBIDDEN)

        # Outside the exam window only an attempt already in progress may be reopened, so
        # that its time-up submit can still reach the server. New attempts are refused.
        availability = contest.availability()
        has_attempt = ExamSession.objects.filter(contest=contest, student=user, status='active').exists()
        if availability == 'upcoming':
            return Response({'error': 'This exam has not opened yet.', 'opens_at': contest.start_time},
                            status=status.HTTP_403_FORBIDDEN)
        if availability == 'closed' and not has_attempt:
            return Response({'error': 'This exam has closed.', 'closed_at': contest.end_time},
                            status=status.HTTP_403_FORBIDDEN)

        # Enrollment Gate
        if contest.visibility in ['invite_only', 'private']:
            is_enrolled = contest.participants.filter(user=user, is_active=True).exists()
            if not is_enrolled:
                return Response({'error': 'You are not assigned to this secure assessment.'}, status=status.HTTP_403_FORBIDDEN)
                
        # Check completed sessions
        completed = ExamSession.objects.filter(contest=contest, student=user, status='completed').exists()
        if completed:
            return Response({
                'error': 'You have already completed this secure exam.',
                'completed': True
            }, status=status.HTTP_400_BAD_REQUEST)
            
        # Resume the in-progress attempt, or start one. The database allows only one active
        # session per student and exam, so a concurrent start loses the race with an
        # IntegrityError and resumes the session the other request created.
        active = ExamSession.objects.filter(contest=contest, student=user, status='active').order_by('start_time', 'id')
        session = active.first()
        if session is None:
            try:
                with transaction.atomic():
                    session = ExamSession.objects.create(
                        contest=contest,
                        student=user,
                        status='active',
                        session_id=str(uuid.uuid4()),
                        time_remaining=contest.duration_minutes * 60,
                        problem=contest.problems.all().first(),
                    )
            except IntegrityError:
                session = active.first()
        
        VERIFICATION_STATUS[session.session_id] = 'pending_frontend'
        
        return Response({
            'session_id': session.session_id,
            'contest_id': contest.id,
            'time_remaining': session.time_remaining,
            'seconds_left': session.seconds_left(),
            'problems': [
                {'problem_id': p.id, 'title': p.title} for p in contest.problems.all()
            ]
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'])
    def enroll_students(self, request, pk=None):
        """Enroll specific candidates (students) to this private assessment"""
        if not request.user.is_staff:
             return Response({'error': 'Unauthorized'}, status=403)
             
        contest = self.get_object()
        student_ids = request.data.get('student_ids', [])
        
        from .models import ContestParticipant
        
        enrolled_count = 0
        for s_id in student_ids:
            user = User.objects.filter(username=s_id).first() or User.objects.filter(email=s_id).first()
            if user:
                ContestParticipant.objects.update_or_create(contest=contest, user=user, defaults={'is_active': True})
                enrolled_count += 1
                
        return Response({'ok': True, 'enrolled_count': enrolled_count})

    @action(detail=True, methods=['get'])
    def student_session(self, request, pk=None):
        """Returns the session details (session_id, status) for a student in this contest"""
        contest = self.get_object()
        student_id = acting_student_id(request, request.query_params.get('student_id'))
        if not student_id:
            return Response({'error': 'Login required'}, status=status.HTTP_403_FORBIDDEN)
            
        user = User.objects.filter(username=student_id).first() or User.objects.filter(email=student_id).first()
        if not user:
            return Response({'error': f'Student "{student_id}" not found'}, status=status.HTTP_404_NOT_FOUND)
            
        # Prefer the in-progress attempt, then the most recent one.
        session = (ExamSession.objects.filter(contest=contest, student=user)
                   .exclude(status='expired')
                   .order_by(models.Case(models.When(status='active', then=0), default=1), '-start_time')
                   .first())
        if not session:
            return Response({'error': 'No session found for this student and contest.'}, status=status.HTTP_404_NOT_FOUND)
            
        return Response({
            'session_id': session.session_id,
            'status': session.status,
            'marks_obtained': session.marks_obtained,
            'is_submitted': session.is_submitted
        })

    @action(detail=True, methods=['get', 'put'])
    def participants(self, request, pk=None):
        """Faculty: GET the enrolled students' usernames; PUT {"usernames": [...]} to set
        exactly who may take a private exam (students not listed are unenrolled)."""
        if not request.user.is_staff:
            return Response({'error': 'Unauthorized'}, status=403)
        contest = self.get_object()
        from .models import ContestParticipant
        if request.method == 'GET':
            names = (ContestParticipant.objects.filter(contest=contest, is_active=True)
                     .order_by('user__username').values_list('user__username', flat=True))
            return Response({'usernames': list(names)})
        usernames = request.data.get('usernames')
        if not isinstance(usernames, list):
            return Response({'error': 'usernames must be a list.'}, status=400)
        users = list(User.objects.filter(username__in=usernames, is_staff=False))
        unknown = sorted(set(usernames) - {u.username for u in users})
        if unknown:
            return Response({'error': f"Unknown student accounts: {', '.join(unknown[:10])}"}, status=400)
        with transaction.atomic():
            ContestParticipant.objects.filter(contest=contest).exclude(user__in=users).update(is_active=False)
            for user in users:
                ContestParticipant.objects.update_or_create(contest=contest, user=user,
                                                            defaults={'is_active': True})
        return Response({'usernames': sorted(u.username for u in users)})

    @action(detail=True, methods=['post'])
    def generate_mcqs(self, request, pk=None):
        """
        Faculty: draft MCQs from notes and/or a reference document with Gemini.

        Form fields: notes (text), file (PDF/.txt/.md, optional), count (1-30), difficulty
        (easy|medium|hard|mixed), question_types (repeatable: see QUESTION_TYPES), focus
        (free-text instructions), avoid (repeatable: question texts not to repeat).
        Returns drafts for review; nothing is saved until the teacher calls add_mcqs.
        """
        from .services import mcq_generator as gen
        contest = self.get_object()

        notes = str(request.data.get('notes', ''))
        upload = request.FILES.get('file')
        document = None
        if upload:
            if upload.size > 10 * 1024 * 1024:
                return Response({'error': 'The document must be 10 MB or smaller.'}, status=400)
            document = (upload.name, upload.read())
        if not document and len(notes.strip()) < 80:
            return Response({'error': 'Paste at least a paragraph of notes, or upload a document.'}, status=400)

        try:
            count = int(request.data.get('count', 10))
        except (TypeError, ValueError):
            count = 0
        if not 1 <= count <= gen.MAX_COUNT:
            return Response({'error': f'Ask for between 1 and {gen.MAX_COUNT} questions.'}, status=400)
        difficulty = str(request.data.get('difficulty', 'mixed')).lower()
        if difficulty not in gen.DIFFICULTIES + ('mixed',):
            return Response({'error': 'Difficulty must be easy, medium, hard or mixed.'}, status=400)
        types = request.data.getlist('question_types') if hasattr(request.data, 'getlist') else request.data.get('question_types', [])
        types = [t for t in (types or []) if t in gen.QUESTION_TYPES]
        if not types:
            return Response({'error': 'Choose at least one question type.'}, status=400)
        focus = str(request.data.get('focus', ''))[:1000]
        extra_avoid = request.data.getlist('avoid') if hasattr(request.data, 'getlist') else request.data.get('avoid', [])
        avoid = list(contest.mcqs.values_list('question_text', flat=True)) + [str(t) for t in (extra_avoid or [])]

        if not gen.ai_configured():
            return Response({
                'code': 'ai_not_configured',
                'error': 'AI question generation needs a Gemini API key. Add GEMINI_API_KEY to '
                         'django_backend/.env and restart the server.',
            }, status=503)
        try:
            drafts = gen.generate_mcq_drafts(notes=notes, document=document, count=count,
                                             difficulty=difficulty, question_types=types,
                                             focus=focus, avoid=avoid)
        except gen.GenerationError as e:
            return Response({'error': str(e)}, status=502)
        return Response({'drafts': drafts, 'requested': count, 'returned': len(drafts)})

    @action(detail=True, methods=['post'])
    def add_mcqs(self, request, pk=None):
        """Faculty: save reviewed questions to this exam, in order, all or nothing."""
        contest = self.get_object()
        items = request.data.get('questions')
        if not isinstance(items, list) or not items:
            return Response({'error': 'Send at least one question.'}, status=400)
        from django.db.models import Max
        start = contest.mcqs.aggregate(m=Max('order'))['m'] or 0
        payload = []
        for i, item in enumerate(items):
            if not isinstance(item, dict):
                return Response({'error': f'Question {i + 1} is not an object.'}, status=400)
            payload.append({**item, 'contest': contest.id, 'order': start + i + 1})
        serializer = MCQQuestionSerializer(data=payload, many=True)
        if not serializer.is_valid():
            errors = [f"Question {i + 1}: {err}" for i, err in enumerate(serializer.errors) if err]
            return Response({'error': '; '.join(errors)[:500]}, status=400)
        with transaction.atomic():
            saved = serializer.save()
        return Response({'questions': MCQQuestionSerializer(saved, many=True).data}, status=201)


class ExamSessionViewSet(viewsets.ModelViewSet):
    queryset = ExamSession.objects.all()
    serializer_class = ExamSessionSerializer
    lookup_field = 'session_id'

    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        qs = ExamSession.objects.all()
        if not user or not user.is_authenticated:
            return qs.none()
        if not user.is_staff:
            # A logged-in student can only reach their own sessions (or unassigned ones,
            # which are claimed during identity verification).
            from django.db.models import Q
            qs = qs.filter(Q(student=user) | Q(student__isnull=True))
        return qs

    def list(self, request, *args, **kwargs):
        if not (request.user.is_authenticated and request.user.is_staff):
            return Response({'error': 'Unauthorized'}, status=403)
        return super().list(request, *args, **kwargs)

    def _staff_only(self, request):
        return None if (request.user.is_authenticated and request.user.is_staff) else \
            Response({'error': 'Unauthorized'}, status=403)

    def update(self, request, *args, **kwargs):
        return self._staff_only(request) or super().update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        return self._staff_only(request) or super().partial_update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        return self._staff_only(request) or super().destroy(request, *args, **kwargs)
    authentication_classes = [NoCSRFSessionAuthentication]
    lookup_field = 'session_id'  # <-- crucial

    def create(self, request):
        serializer = self.get_serializer(data=request.data)
        if serializer.is_valid():
            session_id = str(uuid.uuid4())
            exam_session = ExamSession.objects.create(
                session_id=session_id,
                problem_id=serializer.validated_data['problem_id'],
                time_remaining=serializer.validated_data.get('time_remaining', 300),
                status='active'
            )
            return Response(ExamSessionSerializer(exam_session).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['post'])
    def submit(self, request, session_id=None):
        try:
            exam_session = self.get_object()
        except Exception as e:
            return Response({'error': f'Session not found: {str(e)}'}, status=status.HTTP_404_NOT_FOUND)

        finalize = request.data.get('finalize', False)
        code = request.data.get('code')
        lang_name = request.data.get('language', 'javascript')
        
        if not code and not finalize:
            return Response({'error': 'Code is required'}, status=status.HTTP_400_BAD_REQUEST)
        if code:
            closed_reason = exam_session.answers_closed_reason()
            if closed_reason:
                return Response({'error': closed_reason, 'code': 'answers_closed'}, status=status.HTTP_409_CONFLICT)
        
        submission_data = None
        
        if code:
            # Debug logging
            print(f"Submit request - Session: {session_id}, Language: {lang_name}, Code length: {len(code)}")

            try:
                lang_obj = Language.objects.get(name__iexact=lang_name)
            except Language.DoesNotExist:
                # Try to create default languages if they don't exist
                if lang_name.lower() in ['javascript', 'js']:
                    lang_obj, created = Language.objects.get_or_create(
                        name='javascript',
                        defaults={
                            'display_name': 'JavaScript',
                            'docker_image': 'node:latest',
                            'execute_command': 'node',
                            'file_extension': '.js',
                            'default_code': 'function solve(...args) {\n  return null;\n}'
                        }
                    )
                elif lang_name.lower() in ['python', 'py']:
                    lang_obj, created = Language.objects.get_or_create(
                        name='python',
                        defaults={
                            'display_name': 'Python',
                            'docker_image': 'python:latest',
                            'execute_command': 'python',
                            'file_extension': '.py',
                            'default_code': 'def solve(*args):\n    return None'
                        }
                    )
                else:
                    return Response({'error': f'Language "{lang_name}" not supported'}, status=status.HTTP_400_BAD_REQUEST)

            # Get user from request if available
            user_obj = None
            if request.user and request.user.is_authenticated:
                user_obj = request.user
            else:
                # Try to get user from student_id in request data
                student_id = request.data.get('student_id')
                if student_id:
                    user_obj = User.objects.filter(username=student_id).first()
            
            # Resolve specific problem
            problem_id = request.data.get('problem_id')
            problem_obj = None
            if problem_id:
                try:
                    from .models import Problem
                    problem_obj = Problem.objects.get(id=problem_id)
                except Problem.DoesNotExist:
                    pass
            if not problem_obj:
                problem_obj = exam_session.problem
            
            try:
                submission = Submission.objects.create(
                    exam_session=exam_session,
                    user=user_obj,  # Link to user if available
                    problem=problem_obj,
                    contest=exam_session.contest,
                    code=code,
                    language=lang_obj,
                    status='running',
                    max_score=problem_obj.points if problem_obj else 0
                )
            except Exception as e:
                return Response({'error': f'Failed to create submission: {str(e)}'}, status=status.HTTP_400_BAD_REQUEST)

            # Build test data
            try:
                test_cases = problem_obj.test_cases.filter(is_active=True).order_by('order', 'id')
                test_data = []
                for tc in test_cases:
                    test_data.append({
                        'name': tc.name,
                        'input': tc.input_data,
                        'expected': tc.expected_output
                    })
            except Exception as e:
                return Response({'error': f'Failed to process test cases: {str(e)}'}, status=status.HTTP_400_BAD_REQUEST)

            # Execute
            code_executor = CodeExecutionView()
            results = code_executor.execute_code(code, lang_name, test_data)

            # Aggregate + persist
            passed = sum(1 for r in results if r.get('passed'))
            total = len(results)
            submission.results_summary = results
            submission.status = 'accepted' if passed == total and total > 0 else 'wrong_answer'
            submission.score = int((passed / total) * submission.max_score) if total else 0
            submission.save()

            # Detailed rows
            try:
                for i, result in enumerate(results):
                    if i < len(test_cases):
                        tc = test_cases[i]
                        TestResult.objects.create(
                            submission=submission,
                            test_case=tc,
                            input_data=json.dumps(_safe_json_loads(result['input'], [])),
                            expected_output=json.dumps(_safe_json_loads(result['expected'], None)),
                            actual_output=json.dumps(result.get('actual')),
                            is_passed=bool(result.get('passed')),
                            execution_time=None,
                            error_message=str(result.get('error') or '')
                        )
            except Exception as e:
                print(f"Warning: Failed to create test results: {str(e)}")
            
            submission_data = SubmissionSerializer(submission).data

        # Finalize the entire session if requested
        if finalize:
            exam_session.is_submitted = True
            exam_session.status = 'completed'
            from django.utils import timezone
            exam_session.end_time = timezone.now()
            exam_session.save()

            # Stop monitoring & Persist ML Metrics
            try:
                proctor = PROCTORING_INSTANCES.pop(exam_session.session_id, None)
                if proctor:
                    proctor.stop_monitoring()
                    # 1. Sync final risk to ProctoringSession
                    final_status = proctor.get_live_status()
                    
                    # 2. Update/Create ProctoringSession record
                    from .models import ProctoringSession
                    proc_data, _ = ProctoringSession.objects.get_or_create(
                        exam_session=exam_session,
                        defaults={'session_id': exam_session.session_id}
                    )
                    proc_data.risk_score = final_status.get('risk_score', 0.0) * 100 # 0-100 scale
                    proc_data.is_flagged = proc_data.risk_score > 75
                    proc_data.face_detection_failures = final_status.get('anomaly_count', 0)
                    proc_data.save()
                    
                    print(f"[ML Cleanup] Session {exam_session.session_id} finalized. Risk: {proc_data.risk_score:.2f}")

            except Exception as e:
                print(f"Warning: Failed to finalize proctoring for session {exam_session.session_id}: {str(e)}")

        if submission_data:
            return Response(submission_data, status=status.HTTP_200_OK)
        return Response({'ok': True, 'session_finalized': True}, status=status.HTTP_200_OK)


    @action(detail=True, methods=['get'])
    def verification_status(self, request, session_id=None):
        try:
            self.get_object()  # ensure exists
        except Exception:
            return Response({'error': 'Session not found'}, status=status.HTTP_404_NOT_FOUND)
        status_str = VERIFICATION_STATUS.get(session_id, 'unknown')
        return Response({'verification_status': status_str})

    @action(detail=True, methods=['post'])
    def verify_face_snapshot(self, request, session_id=None):
        """
        Received a snapshot from the frontend.
        1. Save it (Session Reference).
        2. Verify against Registered Profile (Identity Check).
        3. If Pass: Start Proctoring using Session Reference (Webcam vs Webcam).
        """
        import base64
        from django.conf import settings
        
        session = self.get_object()
        # Verify the logged-in student against *their own* reference photo; a
        # client-supplied student_id must not select someone else's photo.
        student_id = acting_student_id(request, request.data.get('student_id'))
        
        if not student_id:
             return Response({'error': 'Login required'}, status=403)
        if session.student and session.student.username != student_id:
             return Response({'error': 'This session belongs to another student.'}, status=403)
        if not session.monitoring_consent_at:
             return Response({'error': 'Agree to exam monitoring before identity verification.',
                              'code': 'consent_required'}, status=403)
        
        # Link student to session if not already set
        if not session.student:
            student_obj = User.objects.filter(username=student_id).first()
            if student_obj:
                session.student = student_obj
                session.save(update_fields=['student'])

        
        # 1. Get Image Data
        image_data = request.data.get('image')
        if not image_data:
            return Response({'error': 'No image data provided'}, status=400)
            
        try:
            # Decode
            if 'base64,' in image_data:
                image_data = image_data.split('base64,')[1]
            img_bytes = base64.b64decode(image_data)
            
            # Save Session Reference
            # New Structure: media/sessions/{username}/{session_id}/session_ref.jpg
            filename = "session_ref.jpg"
            save_dir = os.path.join(settings.MEDIA_ROOT, 'sessions', student_id, str(session.session_id))
            os.makedirs(save_dir, exist_ok=True)
            session_ref_path = os.path.join(save_dir, filename)
            
            with open(session_ref_path, 'wb') as f:
                f.write(img_bytes)
                
            print(f"Saved session reference: {session_ref_path}")
            
            # --- Initialize ML Engine ---
            from .services.ml_adapter import create_engine
            engine = create_engine()

            # 2. Get Registered Photo (Scrubbed Path)
            # Structure: media/students/{student_id}/reference.jpg
            
            # 1. Try Exact Match First
            student_ref_dir = os.path.join(settings.MEDIA_ROOT, 'students', student_id)
            reg_path = os.path.join(student_ref_dir, 'reference.jpg')
            
            if not os.path.exists(reg_path):
                # 2. Try Walking to find case-insensitive match
                # Often username is "Shyam" but folder is "shyam" or vice versa
                students_root = os.path.join(settings.MEDIA_ROOT, 'students')
                found_dir = None
                if os.path.exists(students_root):
                     for d in os.listdir(students_root):
                         if d.lower() == student_id.lower():
                             found_dir = d
                             break
                
                if found_dir:
                    reg_path = os.path.join(students_root, found_dir, 'reference.jpg')
            
            found_reg = os.path.exists(reg_path)
            
            # --- DEBUG LOGGING ---
            print(f"\n[VERIFY DEBUG]")
            print(f"  > CWD:                 '{os.getcwd()}'")
            print(f"  > MEDIA_ROOT:          '{settings.MEDIA_ROOT}'")
            print(f"  > Incoming Student ID: '{student_id}'")
            print(f"  > Looking for Path:    '{reg_path}'")
            print(f"  > Exists?              {found_reg}")
            if not found_reg:
                try:
                    std_root = os.path.join(settings.MEDIA_ROOT, 'students')
                    print(f"  > Students Dir ({std_root}) Contents: {os.listdir(std_root) if os.path.exists(std_root) else 'DIR NOT FOUND'}")
                except Exception as e:
                    print(f"  > Error listing dir: {e}")
            print("--------------------\n")
            # ---------------------

            if not found_reg:
                print(f"[Verification] ERROR: No reference photo found at {reg_path}")
            
            print(f"Verifying Session Ref {session_ref_path} vs Registered {reg_path}")
            
            verified = False
            sim = 0.0
            
            from .services.ml_adapter import create_engine
            if found_reg:
                emb1 = engine.uc1.get_embedding(reg_path)
                emb2 = engine.uc1.get_embedding(session_ref_path)
                
                if emb1 is not None and emb2 is not None:
                    sim = engine.uc1.compute_similarity(emb1, emb2)
                    verified = sim > 0.45 # Lowered to 0.45 for better user experience
                    print(f"Verification Sim: {sim:.4f} -> {verified}")
                else:
                    print("Face not detected in one of the images.")
                    verified = False
                    return Response({'verified': False, 'similarity': 0.0, 'error': 'No face detected in camera or profile photo.'}, status=200)

            else:
                print("Retrieval Error: No Reference Photo Found for User.")
                # STRICT MODE: If account has no photo, they cannot take the exam.
                verified = False
                return Response({'verified': False, 'similarity': 0.0, 'error': 'Account Reference Photo Missing. Please contact Admin.'}, status=200) 
            
            if verified:
                # 3. Create Audit Record for Identity Verification
                from .models import ProctoringRecord
                ProctoringRecord.objects.create(
                    session=session,
                    risk_score=0.0,
                    violation_type='identity_verified',
                    frame_path=f"/media/sessions/{student_id}/{session.session_id}/session_ref.jpg",
                    meta_data={'similarity': float(sim), 'method': 'uc1_resnet'}
                )
                
                # 4. Start Proctoring with NEW Reference
                # Important: Use the SESSION REF (Webcam) for proctoring
                proctor = ProctoringSystem()
                proctor.start_monitoring(student_id, image_path=session_ref_path)
                PROCTORING_INSTANCES[session.session_id] = proctor
                
                VERIFICATION_STATUS[session.session_id] = 'verified'
                
                return Response({'verified': True, 'similarity': sim})
            else:
                 VERIFICATION_STATUS[session.session_id] = 'failed'
                 return Response({'verified': False, 'similarity': sim, 'error': 'Face mismatch'}, status=200)

        except Exception as e:
            print(f"Verification Error: {e}")
            return Response({'error': str(e)}, status=500)

    @action(detail=False, methods=['get'])
    def check_enrollment(self, request):
        """Check if a student has a registered reference photo."""
        student_id = acting_student_id(request, request.query_params.get('student_id'))
        if not student_id:
             return Response({'error': 'Login required'}, status=403)
             
        student_ref_dir = os.path.join(settings.MEDIA_ROOT, 'students', student_id)
        reg_path = os.path.join(student_ref_dir, 'reference.jpg')
        
        # Also check lowercase to be robust
        exists = os.path.exists(reg_path) or os.path.exists(os.path.join(settings.MEDIA_ROOT, 'students', student_id.lower(), 'reference.jpg'))
        
        return Response({'enrolled': exists})

    @action(detail=False, methods=['post'])
    def enroll_biometric(self, request):
        """
        Self-service biometric enrollment.
        Saves photo to media/students/{student_id}/reference.jpg
        """
        # A student can only (re)enrol their own reference photo.
        student_id = acting_student_id(request, request.data.get('student_id'))
        image_data = request.data.get('image')
        
        if not student_id or not image_data:
            return Response({'error': 'Missing student_id or image'}, status=400)
            
        try:
            if 'base64,' in image_data:
                image_data = image_data.split('base64,')[1]
            img_bytes = base64.b64decode(image_data)
            
            final_dir = os.path.join(settings.MEDIA_ROOT, 'students', student_id)
            os.makedirs(final_dir, exist_ok=True)
            final_path = os.path.join(final_dir, 'reference.jpg')
            
            with open(final_path, 'wb') as f:
                f.write(img_bytes)
                
            print(f"[Enrollment] Successful: {student_id}")
            return Response({'ok': True, 'message': 'Biometric identity enrolled.'})
        except Exception as e:
            return Response({'error': str(e)}, status=500)

    @action(detail=True, methods=['post'])
    def capture_id_card(self, request, session_id=None):
        """
        [DECOMMISSIONED] Step 2 of MFA: Capture Student ID Card.
        Now AUTO-PASSES for high-velocity proctoring.
        """
        print(f"ID Card Capture: AUTO-PASS triggered for session {session_id}")
        return Response({'verified': True, 'ok': True})

    @action(detail=True, methods=['post'])
    def warn_student(self, request, session_id=None):
        """
        Faculty intervention: send a warning message to the student.
        """
        if not request.user.is_staff:
            return Response({'error': 'Unauthorized'}, status=403)
            
        message = request.data.get('message', 'Please focus on your exam.')
        proctor = PROCTORING_INSTANCES.get(session_id)
        
        if proctor:
            proctor.latest_status['intervention_message'] = message
            proctor.latest_status['intervention_id'] = int(time.time())
            print(f"[Intervention] Warning sent to session {session_id}: {message}")
            return Response({'ok': True})
        else:
            return Response({'error': 'Session not found or inactive'}, status=404)

    @action(detail=True, methods=['get'])
    def mcq_results(self, request, session_id=None):
        """MCQ score for a submitted attempt, plus each question's correct answer and
        explanation once the exam has closed (so answers cannot reach students still taking
        it). Faculty always get the full breakdown."""
        session = self.get_object()
        staff = request.user.is_staff
        if not staff and session.student_id != request.user.id:
            return Response({'error': 'Not your session.'}, status=403)
        if not staff and session.status == 'active':
            return Response({'error': 'Submit the exam to see your results.'}, status=409)
        contest = session.contest
        questions = list(contest.mcqs.order_by('order', 'id')) if contest else []
        answers = {a.question_id: a for a in session.mcq_submissions.all()}
        released = staff or (contest is not None and contest.availability() == 'closed')
        score = sum(q.marks for q in questions if answers.get(q.id) and answers[q.id].is_correct)
        data = {
            'score': score,
            'max_score': sum(q.marks for q in questions),
            'correct': sum(1 for q in questions if answers.get(q.id) and answers[q.id].is_correct),
            'total': len(questions),
            'released': released,
            'release_at': contest.end_time if contest else None,
            'questions': [],
        }
        if released:
            data['questions'] = [{
                'id': q.id,
                'question_text': q.question_text,
                'options': q.options,
                'correct_option': q.correct_option,
                'selected_option': answers[q.id].selected_option if q.id in answers else None,
                'is_correct': bool(answers.get(q.id) and answers[q.id].is_correct),
                'marks': q.marks,
                'explanation': q.explanation,
                'difficulty': q.difficulty,
            } for q in questions]
        return Response(data)

    @action(detail=True, methods=['post', 'get'])
    def submit_mcqs(self, request, session_id=None):
        """
        Handle MCQ submissions. 
        - GET: Returns the student's current selected choices for this session.
        - POST: Saves student choices and returns updated scoring.
        """
        session = self.get_object()
        
        if request.method == 'GET':
            submissions = session.mcq_submissions.all()
            data = [{'question_id': sub.question_id, 'selected_option': sub.selected_option} for sub in submissions]
            return Response(data)
            
        closed_reason = session.answers_closed_reason()
        if closed_reason:
            return Response({'error': closed_reason, 'code': 'answers_closed'}, status=409)

        responses = request.data.get('responses', [])
        
        from .models import MCQQuestion, MCQSubmission
        total_score = 0
        questions_processed = 0
        
        for resp in responses:
            q_id = resp.get('question_id')
            selected = resp.get('selected')
            
            try:
                # If no contest, allow repository-wide lookup
                if session.contest:
                    question = MCQQuestion.objects.get(id=q_id, contest=session.contest)
                else:
                    question = MCQQuestion.objects.get(id=q_id)

                is_correct = (selected == question.correct_option)
                
                MCQSubmission.objects.update_or_create(
                    exam_session=session,
                    question=question,
                    student=session.student if session.student else (request.user if request.user.is_authenticated else None),
                    defaults={'selected_option': selected, 'is_correct': is_correct}
                )

                
                if is_correct: total_score += question.marks
                questions_processed += 1
            except MCQQuestion.DoesNotExist:
                continue

        # Recompute from *all* saved answers: the quiz autosaves one answer per request,
        # so using only this request's total would overwrite the score with the marks
        # of the last clicked question.
        total_score = sum(
            sub.question.marks
            for sub in session.mcq_submissions.select_related('question').all()
            if sub.is_correct
        )
        session.marks_obtained = total_score
        session.save(update_fields=['marks_obtained'])

        # Finalize only on an explicit request. The quiz workspace autosaves every
        # answer through this endpoint, so finalizing implicitly here would end an
        # MCQ-only exam (and its proctoring) on the student's very first click.
        # Normal finalization happens via the session `submit` action.
        finalize = str(request.data.get('finalize', '')).lower() in ('1', 'true')
        if finalize and session.status != 'completed':
            session.is_submitted = True
            session.status = 'completed'
            from django.utils import timezone
            session.end_time = timezone.now()
            session.save()
            
            # Stop ML
            proctor = PROCTORING_INSTANCES.pop(session.session_id, None)
            if proctor: proctor.stop_monitoring()

        return Response({'ok': True, 'score': total_score, 'processed': questions_processed})

    @action(detail=True, methods=['post', 'get', 'put', 'patch'])
    def upload_essay(self, request, session_id=None):
        """
        Handle subjective PDF/answer script uploads.
        - GET: Returns the essay submission detail(s).
        - POST: Saves S3/Cloud Storage object pointers and initializes LLM grading mocks.
        - PUT/PATCH: Allows faculty to override/edit scores or rubric evaluations.
        """
        session = self.get_object()
        
        if request.method == 'GET':
            essay = session.essay_submissions.first()
            if not essay:
                return Response({'detail': 'No essay submission exists for this session.'}, status=404)
            serializer = EssaySubmissionSerializer(essay)
            return Response(serializer.data)
            
        elif request.method in ['PUT', 'PATCH']:
            # Grade overrides are for faculty only; a student must not set their own score.
            if not request.user.is_staff:
                return Response({'error': 'Only faculty can change a grade.'}, status=403)
            essay = session.essay_submissions.first()
            if not essay:
                return Response({'error': 'No essay submission exists to grade.'}, status=404)
                
            llm_score = request.data.get('llm_score', essay.llm_score)
            evaluation_rubric = request.data.get('evaluation_rubric', essay.evaluation_rubric)
            
            if not request.user.is_authenticated or not request.user.is_staff:
                return Response({'error': 'Only faculty can change essay grades.'}, status=403)
            essay.llm_score = llm_score
            if isinstance(evaluation_rubric, dict):
                evaluation_rubric = {**evaluation_rubric, 'status': 'faculty_graded'}
            essay.evaluation_rubric = evaluation_rubric
            essay.save(update_fields=['llm_score', 'evaluation_rubric'])
            
            serializer = EssaySubmissionSerializer(essay)
            return Response(serializer.data)

        # POST logic: the answer script is uploaded as multipart `file` (preferred).
        # `pdf_file_url` is still accepted for an already-hosted document.
        student_obj = session.student or (request.user if request.user.is_authenticated else None)
        if not student_obj:
            return Response({'error': 'No authenticated student linked to session'}, status=400)
        closed_reason = session.answers_closed_reason()
        if closed_reason:
            return Response({'error': closed_reason, 'code': 'answers_closed'}, status=409)

        upload = request.FILES.get('file')
        grading_source = None
        if upload is not None:
            allowed_ext = {'.pdf', '.png', '.jpg', '.jpeg'}
            ext = os.path.splitext(upload.name)[1].lower()
            if ext not in allowed_ext:
                return Response({'error': 'Upload a PDF, PNG or JPEG answer script.'}, status=400)
            if upload.size > 10 * 1024 * 1024:
                return Response({'error': 'Answer script must be 10 MB or smaller.'}, status=400)

            from django.utils.text import get_valid_filename
            rel_dir = os.path.join('essays', student_obj.username, str(session.session_id))
            abs_dir = os.path.join(settings.MEDIA_ROOT, rel_dir)
            os.makedirs(abs_dir, exist_ok=True)
            safe_name = f"{int(time.time())}_{get_valid_filename(os.path.basename(upload.name))}"
            abs_path = os.path.join(abs_dir, safe_name)
            with open(abs_path, 'wb') as dest:
                for chunk in upload.chunks():
                    dest.write(chunk)
            grading_source = abs_path
            file_url = request.build_absolute_uri(f"{settings.MEDIA_URL}{rel_dir}/{safe_name}".replace(os.sep, '/'))
            if not file_url.startswith('http'):
                file_url = '/' + file_url.lstrip('/')
        else:
            file_url = request.data.get('pdf_file_url')
            if not file_url:
                return Response({'error': 'Attach the answer script as `file`.'}, status=400)
            grading_source = file_url

        # Get descriptive questions list if it's descriptive/hybrid
        descriptive_questions = []
        if session.contest:
            for dq in session.contest.descriptive_questions.all().order_by('order'):
                descriptive_questions.append({
                    'question_text': dq.question_text,
                    'max_marks': dq.max_marks,
                    'model_answer': dq.model_answer
                })

        # AI grading. If it cannot run (no GEMINI_API_KEY, API error, unparsable reply),
        # the script is kept and marked for manual review -- a score is never invented.
        try:
            from exams.services.essay_evaluator import evaluate_subjective_essay
            rubric_payload = evaluate_subjective_essay(grading_source, descriptive_questions=descriptive_questions)
            llm_score = rubric_payload.get('llm_score')
            if not isinstance(llm_score, (int, float)):
                raise ValueError('Grader response did not contain a numeric llm_score.')
            llm_score = int(max(0, min(100, llm_score)))
            rubric_payload['status'] = 'graded'
        except Exception as e:
            print(f"[LLM Grader] Automatic evaluation unavailable: {e}. Marking for faculty review.")
            llm_score = None
            rubric_payload = {
                'status': 'pending_review',
                'grader_error': str(e),
                'rubrics_eval': {},
                'grammar_check': {'error_count': 0, 'corrections': []},
                'detailed_justification': 'Automatic AI grading was unavailable for this submission. '
                                          'Your answer script has been saved and will be graded by faculty.',
            }

        essay, created = EssaySubmission.objects.update_or_create(
            exam_session=session,
            student=student_obj,
            defaults={
                'pdf_file_url': file_url,
                'llm_score': llm_score,
                'evaluation_rubric': rubric_payload
            }
        )

        return Response({
            'ok': True,
            'essay_id': essay.id,
            'score': essay.llm_score,
            'status': rubric_payload.get('status'),
            'rubric': essay.evaluation_rubric
        })

    @action(detail=True, methods=['get'])
    def proctoring_status(self, request, session_id=None):
        cleanup_stale_sessions() # 🛡️ Industrial Hardening: Purge inactive sessions
        try:
            session = self.get_object()  # ensure exists
        except Exception:
            return Response({'error': 'Session not found'}, status=status.HTTP_404_NOT_FOUND)
        
        # Get live proctoring status
        proctor = PROCTORING_INSTANCES.get(session_id)
        if proctor:
            try:
                live_status = proctor.get_live_status()
                # Add contest type for frontend logic
                live_status['contest_type'] = session.contest.contest_type if session.contest else 'practice'
                
                # Fetch MCQs if it's MCQ/Hybrid (Sorted)
                if session.contest and session.contest.contest_type in ['mcq', 'hybrid']:

                    from .models import MCQQuestion
                    mcqs = MCQQuestion.objects.filter(contest=session.contest).order_by('order').values('id', 'question_text', 'options', 'marks')
                    live_status['mcqs'] = list(mcqs)
                
                # Fetch Problems if it's Coding/Hybrid (Sorted)
                if session.contest and session.contest.contest_type in ['coding', 'hybrid']:

                    from .models import ContestProblem
                    problems = ContestProblem.objects.filter(contest=session.contest).order_by('order').values('problem_id', 'problem__title', 'time_limit_override')
                    live_status['problems'] = list(problems)
                
                return Response(live_status)

            except Exception as e:
                return Response({'error': f'Failed: {str(e)}'}, status=500)
        else:
            return Response({
                'is_active': False,
                'contest_type': session.contest.contest_type if session.contest else 'practice',

                'head_pose': "Session Inactive",
                'left_eye_dir': 'Unknown',
                'right_eye_dir': 'Unknown',
                'left_eye_img': '',
                'right_eye_img': '',
                'last_update': time.time(),
                'anomaly_count': 0,
                'face_confidence': 0.0,
                'is_completed': True,
                'monitoring': False,
                'status': 'completed'
            })

    @action(detail=True, methods=['post'])
    def event(self, request, session_id=None):
        """Proctoring/security events from frontend."""
        exam_session = self.get_object()
        payload = request.data or {}
        event_type = payload.get('type', 'unknown')
        description = payload.get('description', '')
        exam_session.add_security_event(event_type, description)
        # lightweight counters
        if event_type == 'tab_switch': exam_session.tab_switches += 1
        if event_type == 'copy_paste': exam_session.copy_paste_attempts += 1
        if event_type == 'right_click': exam_session.right_click_attempts += 1
        exam_session.save()
        return Response({'ok': True})

    @action(detail=True, methods=['post'])
    def consent(self, request, session_id=None):
        """Record that the student agreed to camera and microphone monitoring for this session."""
        session = self.get_object()
        if request.user.is_staff or (session.student and session.student_id != request.user.id):
            return Response({'error': 'Only the student taking this exam can give consent.'}, status=403)
        if request.data.get('agree') is not True:
            return Response({'error': 'Consent was not given.'}, status=400)
        if not session.monitoring_consent_at:
            session.monitoring_consent_at = timezone.now()
            session.save(update_fields=['monitoring_consent_at'])
        return Response({'consented_at': session.monitoring_consent_at})

    @action(detail=True, methods=['post'])
    def receive_frame(self, request, session_id=None):
        """
        Receives a frame from the frontend (Client-Side Proctoring)
        and pushes it to the ML Engine (Asynchronously).
        """
        session = self.get_object()
        if not session.monitoring_consent_at:
            return Response({'error': 'Monitoring consent has not been given for this session.',
                             'code': 'consent_required'}, status=403)
        frame_data = request.data.get('frame')
        audio_volume = request.data.get('audio_volume', None)
        
        # Touch session before cleanup
        proctor = PROCTORING_INSTANCES.get(session_id)
        if proctor:
            proctor.latest_status['last_update'] = time.time()
            
        cleanup_stale_sessions()
        
        if not frame_data:
            return Response({'error': 'No frame data'}, status=400)
            
        # --- BLACK BOX EVIDENCE LOGIC ---
        # If risk is extremely high, we capture this frame for the audit trail.
        proctor = PROCTORING_INSTANCES.get(session_id)
        if proctor and proctor.latest_status.get('risk_score', 0) > 0.8:
            try:
                # Throttling: only save one evidence frame every 30 seconds
                last_ev = getattr(proctor, '_last_evidence_ts', 0)
                if time.time() - last_ev > 30:
                    if 'base64,' in frame_data:
                        raw_frame = frame_data.split('base64,')[1]
                    else:
                        raw_frame = frame_data
                        
                    ev_bytes = base64.b64decode(raw_frame)
                    ev_name = f"violation_{int(time.time())}.jpg"
                    ev_dir = os.path.join(settings.MEDIA_ROOT, 'sessions', session.student.username if session.student else 'unknown', str(session.session_id))
                    os.makedirs(ev_dir, exist_ok=True)
                    ev_path = os.path.join(ev_dir, ev_name)
                    
                    with open(ev_path, 'wb') as f:
                        f.write(ev_bytes)
                    
                    # Log to ProctoringRecord
                    from .models import ProctoringRecord
                    ProctoringRecord.objects.create(
                        session=session,
                        risk_score=proctor.latest_status.get('risk_score', 0.8),
                        violation_type='high_risk_evidence',
                        frame_path=f"/media/sessions/{session.student.username if session.student else 'unknown'}/{session.session_id}/{ev_name}",
                        meta_data={'description': 'Automatic Black Box Capture due to High Risk'}
                    )
                    proctor._last_evidence_ts = time.time()
                    print(f"[Evidence] Captured high-risk frame for session {session_id}")
            except Exception as e:
                print(f"[Evidence] Failed to capture frame: {e}")
            
        if session.session_id in PROCTORING_INSTANCES:
            proctor = PROCTORING_INSTANCES[session.session_id]
            
            if hasattr(proctor, 'process_external_frame'):
                # ─── Thread Throttling (Logical Hardening) ───
                # Check if AI is busy with previous frame or still initializing
                if getattr(proctor, 'is_processing', False):
                    # Still busy, skip this frame to prevent overload
                    resp = {**proctor.latest_status}
                    resp['busy'] = True
                    return Response(resp)
                    
                # ─── Synchronous ML Processing (Live Feedback) ───
                # Process synchronously so the response contains the analysis of the current frame
                proctor.process_external_frame(frame_data, audio_volume=audio_volume)
                
                # Record update time to prevent cleanup
                proctor.latest_status['last_update'] = time.time()
                
                # ─── SENTINEL PRIME: Automated Enforcement (RELAXED FOR TESTING) ───
                # Support configurable strictness (low, medium, high) from request/params/headers
                # Strictness tiers, EMA and uncertainty gate are defined once in the
                # `deployment` block of proctoring_ml_module/config.yaml (paper values).
                from proctoring_ml_module.deployment_policy import resolve_tier, update_strikes
                policy = getattr(proctor, 'deployment', {}) or {}
                strictness, risk_threshold, strike_limit = resolve_tier(
                    policy, request.data.get('strictness', request.query_params.get('strictness'))
                )

                smoothed_risk = proctor.latest_status.get('risk_score', 0.0)
                uncertainty = proctor.latest_status.get('uncertainty', 0.0)

                # Uncertainty-gated strike counter (shared with scripts/validate_deployment_policy.py)
                strikes = update_strikes(
                    getattr(proctor, '_critical_strike_count', 0), smoothed_risk, uncertainty, risk_threshold, policy
                )
                proctor._critical_strike_count = strikes
                if strikes >= strike_limit:
                    session.last_command = 'TERMINATE'
                    session.save(update_fields=['last_command'])
                    print(f"[Sentinel Prime] AUTO-TERMINATING session {session_id} due to total sustained violation under {strictness} strictness.")

                # ─── Intervention Propagation ───
                # Bundle the faculty's last_command into the real-time response
                with proctor.lock:
                    resp_data = {**proctor.latest_status}
                resp_data['last_command'] = session.last_command
                
                # Clear command once dispatched so it only fires once on student side
                if session.last_command != 'NONE':
                    session.last_command = 'NONE' # Reset to neutral
                    session.save(update_fields=['last_command'])

                return Response(resp_data)
        
        return Response({'is_active': False, 'head_pose': 'Session Error'})

    @action(detail=True, methods=['get'])
    def export_report(self, request, session_id=None, **kwargs):


        """
        Generates a consolidated evidence report for faculty/admin review.
        Aggregates proctoring statistics, violations, and snapshot timeline.
        """
        session = self.get_object()
        records = ProctoringRecord.objects.filter(session=session).order_by('timestamp')
        
        # Aggregation Logic
        stats = {
            'total_violations': 0,
            'violation_counts': {},
            'avg_risk': 0.0,
            'max_risk': 0.0,
            'duration_mins': 0
        }
        
        total_risk = 0
        gallery_records = []
        
        for r in records:
            total_risk += r.risk_score
            stats['max_risk'] = max(stats['max_risk'], r.risk_score)
            
            if r.violation_type:
                stats['total_violations'] += 1
                vtype = r.violation_type
                stats['violation_counts'][vtype] = stats['violation_counts'].get(vtype, 0) + 1
                
                # Add to gallery if it's a violation with a frame
                if r.frame_path:
                    gallery_records.append(r)
            
            # Also add high risk frames to gallery
            elif r.risk_score > 0.6 and r.frame_path:
                 gallery_records.append(r)
        
        if records.count() > 0:
            stats['avg_risk'] = total_risk / records.count()
            
        context = {
            'session': session,
            'student': session.student,
            'contest': session.contest,
            'stats': stats,
            'records': records[:200], # Timeline
            'chart_data': {
                'labels': [r.timestamp.strftime('%H:%M:%S') for r in records],
                'scores': [r.risk_score for r in records]
            },
            'gallery': gallery_records[:24], # 6x4 grid
            'generated_at': time.ctime()
        }
        
        return render(request, 'exams/evidence_report.html', context)

    @action(detail=True, methods=['get'])
    def session_history(self, request, session_id=None):
        """
        Returns the risk trajectory and timeline of proctoring events for this session.
        Integrates both in-memory live buffer (for active sessions) and persistent database records.
        """
        try:
            session = self.get_object()
        except Exception:
            return Response({'error': 'Session not found'}, status=status.HTTP_404_NOT_FOUND)

        history = []

        # 1. Try to load from live active proctoring instances
        proctor = PROCTORING_INSTANCES.get(session.session_id)
        if proctor and hasattr(proctor, 'get_risk_history'):
            raw_history = proctor.get_risk_history()
            # Return last 150 points max to keep payloads small
            for pt in raw_history[-150:]:
                if isinstance(pt, dict):
                    # Live adapter entries are raw engine metrics keyed by epoch
                    # timestamp; normalise them to the same shape as DB records.
                    ts = pt.get('timestamp')
                    if isinstance(ts, (int, float)):
                        from datetime import datetime, timezone as dt_tz
                        ts = datetime.fromtimestamp(ts, tz=dt_tz.utc).isoformat()
                    risk = pt.get('smoothed_risk', pt.get('risk_score', pt.get('risk', 0.0)))
                    vtype = pt.get('violation_type') or pt.get('violation')
                    if vtype == 'SAFE':
                        vtype = None
                    meta = {
                        k: float(v) for k, v in pt.items()
                        if k not in ('timestamp', 'risk', 'risk_score', 'smoothed_risk', 'violation_type', 'violation')
                        and isinstance(v, (int, float)) and not isinstance(v, bool)
                    }
                    if isinstance(pt.get('signal_status'), dict):
                        meta['signal_status'] = pt['signal_status']  # which experts actually measured
                    history.append({
                        "timestamp": ts or timezone.now().isoformat(),
                        "risk_score": float(risk or 0.0),
                        "violation": vtype,
                        "frame_url": pt.get('frame_url'),
                        "meta_data": meta,
                    })
                else:
                    history.append({
                        "timestamp": timezone.now().isoformat(),
                        "risk_score": float(pt),
                        "violation": None,
                        "frame_url": None,
                        "meta_data": {}
                    })
        
        # 2. Persistent ProctoringRecord models: the full timeline when no live buffer
        #    exists, otherwise only evidence records (captured frames) merged in.
        records = session.proctoring_records.all().order_by('timestamp')
        if history:
            records = records.exclude(frame_path__isnull=True).exclude(frame_path='')
        for r in records:
            meta = r.meta_data if isinstance(r.meta_data, dict) else {}
            history.append({
                "timestamp": r.timestamp.isoformat(),
                "risk_score": float(r.risk_score or 0.0),
                "violation": r.violation_type,
                "frame_url": r.frame_path if r.frame_path else None,
                "meta_data": {k: v for k, v in meta.items() if isinstance(v, (int, float, str)) and not isinstance(v, bool)}
            })

        # Chronological order (oldest first); the client reads the last entry as "current".
        history.sort(key=lambda h: h.get("timestamp") or "")

        return Response({
            "session_id": session.session_id,
            "student_id": session.student.username if session.student else 'Unknown',
            "history": history
        })

    @action(detail=True, methods=['get'])
    def submissions(self, request, session_id=None):
        """
        Returns all code submissions for this session with test case grader details.
        """
        try:
            session = self.get_object()
        except Exception:
            return Response({'error': 'Session not found'}, status=status.HTTP_404_NOT_FOUND)
            
        submissions = session.submissions.all().order_by('-submitted_at')
        serializer = SubmissionSerializer(submissions, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['post'], permission_classes=[IsAdminUser])
    def send_command(self, request, session_id=None):
        """
        Faculty action to push a remote command to the student's terminal.
        Available: PAUSE, RESUME, WARN, TERMINATE
        """
        session = self.get_object()
        command = request.data.get('command', 'NONE').upper()
        if command not in ['PAUSE', 'RESUME', 'WARN', 'TERMINATE', 'NONE']:
            return Response({'error': 'Invalid command'}, status=400)
            
        session.last_command = command
        # The exam clock stops while a proctor has the session paused.
        if command == 'PAUSE':
            session.pause()
        elif command in ('RESUME', 'TERMINATE'):
            session.resume()
        session.save(update_fields=['last_command', 'paused_at', 'paused_seconds'])
        return Response({'status': 'Command queued', 'command': command, 'seconds_left': session.seconds_left()})


@api_view(['GET'])
@login_required
def dashboard_stats(request):
    """Returns analytics for the faculty command center"""
    if not request.user.is_staff:
        return Response({'error': 'Unauthorized'}, status=403)
    
    from .models import Problem, MCQQuestion, Contest, ExamSession, ProctoringRecord
    from django.utils import timezone
    from datetime import timedelta
    
    now = timezone.now()
    last_24h = now - timedelta(hours=24)
    
    stats = {
        'total_problems': Problem.objects.count(),
        'total_mcqs': MCQQuestion.objects.count(),
        'active_sessions': sum(1 for _ in in_progress_sessions()),  # same definition as the live list
        'verified_students': User.objects.filter(is_staff=False).count(), # Simplification
        'recent_anomalies': ProctoringRecord.objects.filter(timestamp__gte=last_24h, risk_score__gt=0.7).count(),
        'total_contests': Contest.objects.count()
    }
    return Response(stats)

@login_required
def faculty_dashboard(request):
    """View for faculty to manage questions and exams"""
    if not request.user.is_staff:
        from django.shortcuts import render
        return render(request, '403.html', status=403)
    
    from .models import Problem, MCQQuestion, Contest, ExamSession
    problems = Problem.objects.all()
    mcqs = MCQQuestion.objects.all()
    contests = Contest.objects.all().order_by('-start_time')
    
    # Get high-risk sessions
    recent_sessions = ExamSession.objects.filter(is_submitted=True).order_by('-end_time')[:10]
    
    context = {
        'problems': problems,
        'mcqs': mcqs,
        'contests': contests,
        'recent_sessions': recent_sessions,
    }
    return render(request, 'exams/faculty_dashboard.html', context)

@login_required
def index(request):
    return render(request, 'ind.html')

@method_decorator(csrf_exempt, name='dispatch')
class loginview(APIView):
    authentication_classes = [NoCSRFSessionAuthentication]
    permission_classes = [AllowAny]
    parser_classes = [JSONParser, FormParser, MultiPartParser]
    def post(self, request):
        try:
            email = (request.data.get('email') or '').strip()
            password = request.data.get('password')

            if not email or not password:
                return Response({'error': 'Email and password are required'}, status=status.HTTP_400_BAD_REQUEST)

            # Resolve to a User by email first; if not found, try as username
            user_obj = User.objects.filter(email__iexact=email).order_by('id').first()
            if not user_obj:
                user_obj = User.objects.filter(username__iexact=email).order_by('id').first()
            if not user_obj:
                return Response({'error': 'Invalid email or password'}, status=status.HTTP_401_UNAUTHORIZED)

            user = authenticate(request, username=user_obj.username, password=password)

            if user is not None:
                # Only block accounts explicitly marked unverified. Users without a
                # profile (e.g. created by `createsuperuser`) must still be able to log in.
                profile = getattr(user, 'profile', None) if hasattr(user, 'profile') else None
                is_verified = getattr(profile, 'is_verified', True) if profile is not None else True
                if is_verified:
                    login(request, user)
                    return Response({'message': 'Login successful', 'redirect': '/student_dashboard'}, status=status.HTTP_200_OK)
                else:
                    return Response({'error': 'Account not verified'}, status=status.HTTP_403_FORBIDDEN)
            else:
                return Response({'error': 'Invalid email or password'}, status=status.HTTP_401_UNAUTHORIZED)
        except Exception as e:
            return Response({'error': f'Unexpected error: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    def get(self, request):
        return render(request, 'login.html')


@method_decorator(csrf_exempt, name='dispatch')   # disable CSRF for this view
class registerview(APIView):
    parser_classes = [MultiPartParser, FormParser]  # allow file upload
    authentication_classes = [NoCSRFSessionAuthentication]
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            serializer = RegisterSerializer(data=request.data)
            if serializer.is_valid():
                user = serializer.save()
                # Start an authenticated session so the SPA can continue straight
                # to the dashboard after registering.
                login(request, user, backend='django.contrib.auth.backends.ModelBackend')
                return Response({
                    "message": "User registered successfully",
                    "redirect": "/dashboard"
                }, status=status.HTTP_201_CREATED)
            # Return detailed validation errors
            error_message = "Registration failed. Please check the following:"
            if isinstance(serializer.errors, dict):
                error_details = []
                for field, errors in serializer.errors.items():
                    if isinstance(errors, list):
                        error_details.append(f"{field}: {', '.join(str(e) for e in errors)}")
                    else:
                        error_details.append(f"{field}: {errors}")
                error_message = "; ".join(error_details) if error_details else str(serializer.errors)
            return Response({
                "error": error_message,
                "details": serializer.errors
            }, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            return Response({
                "error": f"An unexpected error occurred: {str(e)}"
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    def get(self, request):
        return render(request, 'register.html')


@method_decorator(csrf_exempt, name='dispatch')
class faculty_loginview(APIView):
    authentication_classes = [NoCSRFSessionAuthentication]
    permission_classes = [AllowAny]
    parser_classes = [JSONParser, FormParser, MultiPartParser]
    
    def post(self, request):
        try:
            email = (request.data.get('email') or '').strip()
            password = request.data.get('password')

            if not email or not password:
                return Response({'error': 'Email and password are required'}, status=status.HTTP_400_BAD_REQUEST)

            # Resolve to a User by email first; if not found, try as username
            user_obj = User.objects.filter(email__iexact=email).order_by('id').first()
            if not user_obj:
                user_obj = User.objects.filter(username__iexact=email).order_by('id').first()
            if not user_obj:
                return Response({'error': 'Invalid email or password'}, status=status.HTTP_401_UNAUTHORIZED)

            user = authenticate(request, username=user_obj.username, password=password)

            if user is not None:
                # Only block accounts explicitly marked unverified. Users without a
                # profile (e.g. created by `createsuperuser`) must still be able to log in.
                profile = getattr(user, 'profile', None) if hasattr(user, 'profile') else None
                is_verified = getattr(profile, 'is_verified', True) if profile is not None else True
                if is_verified:
                    login(request, user)
                    # Faculty redirect - can be customized later
                    return Response({'message': 'Login successful', 'redirect': '/student_dashboard'}, status=status.HTTP_200_OK)
                else:
                    return Response({'error': 'Account not verified'}, status=status.HTTP_403_FORBIDDEN)
            else:
                return Response({'error': 'Invalid email or password'}, status=status.HTTP_401_UNAUTHORIZED)
        except Exception as e:
            return Response({'error': f'Unexpected error: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    def get(self, request):
        return render(request, 'login.html', {'role': 'faculty'})


@method_decorator(csrf_exempt, name='dispatch')
class faculty_registerview(APIView):
    parser_classes = [MultiPartParser, FormParser]
    authentication_classes = [NoCSRFSessionAuthentication]
    permission_classes = [AllowAny]

    def post(self, request):
        # Faculty accounts get staff rights (all student data, exam control), so
        # self-registration requires the invite code configured on the server.
        import hmac
        expected = os.getenv('FACULTY_INVITE_CODE', '').strip()
        provided = str(request.data.get('invite_code', '')).strip()
        if not expected:
            return Response({'error': 'Faculty self-registration is disabled. Ask an administrator to create your account.'},
                            status=status.HTTP_403_FORBIDDEN)
        if not hmac.compare_digest(provided.encode(), expected.encode()):
            return Response({'error': 'Invalid faculty invite code.'}, status=status.HTTP_403_FORBIDDEN)

        serializer = RegisterSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.save()
            # Elevate to staff to grant access to proctoring dashboards
            user.is_staff = True
            user.save()
            login(request, user, backend='django.contrib.auth.backends.ModelBackend')
            return Response({
                "message": "Faculty registered successfully",
                "redirect": "/faculty"
            }, status=status.HTTP_201_CREATED)
        error_details = []
        for field, errors in serializer.errors.items():
            msgs = errors if isinstance(errors, list) else [errors]
            error_details.append(f"{field}: {', '.join(str(e) for e in msgs)}")
        return Response({
            "error": "; ".join(error_details) or "Registration failed.",
            "details": serializer.errors
        }, status=status.HTTP_400_BAD_REQUEST)

    def get(self, request):
        return render(request, 'register.html', {'role': 'faculty'})


def frontend_view(request):
    return render(request, 'exams/index.html')


from rest_framework import permissions

class AuthSessionCheckView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    
    def get(self, request):
        """Professional session verification endpoint"""
        user = request.user
        # Check if user is staff (Faculty indicator)
        role = 'faculty' if user.is_staff else 'student'
        return Response({
            'user': {
                'username': user.username,
                'email': user.email,
                'role': role
            }
        })
