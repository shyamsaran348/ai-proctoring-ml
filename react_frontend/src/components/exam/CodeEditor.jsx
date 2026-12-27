import React, { useState, useEffect } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { python } from '@codemirror/lang-python';
import { javascript } from '@codemirror/lang-javascript';
import { Play, CheckCircle, XCircle, Code2, AlertTriangle, Send } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { Button, Select } from '../ui';

const safeJsonParse = (value) => {
  if (value === null || value === undefined || value === '') return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

export default function CodeEditor({ sessionId, problemId }) {
  // Store code draft for each problem to prevent data loss on tab switch
  const [codeDrafts, setCodeDrafts] = useState({});
  const [code, setCode] = useState('');
  const [language, setLanguage] = useState('python');
  const [isExecuting, setIsExecuting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [stdout, setStdout] = useState(null);
  const [testResults, setTestResults] = useState(null);
  const [problemDetails, setProblemDetails] = useState(null);
  const { toast } = useToast();

  // Load problem details dynamically to get the seeded starter code
  useEffect(() => {
    if (!problemId) return;
    api.get(`/problems/${problemId}/`)
      .then(res => {
        setProblemDetails(res.data);
      })
      .catch(err => {
        console.error("Failed to load problem details:", err);
      });
  }, [problemId]);

  // Drafts are kept per problem *and* language, so switching language loads that
  // language's starter code instead of keeping code written for another language.
  const draftKey = problemId ? `${problemId}:${language}` : null;

  // Load starter code or draft code when active problem or language changes
  useEffect(() => {
    if (!problemId) return;

    if (codeDrafts[draftKey] !== undefined) {
      setCode(codeDrafts[draftKey]);
    } else if (problemDetails && problemDetails.language_specific_code && problemDetails.language_specific_code[language]) {
      setCode(problemDetails.language_specific_code[language]);
    } else {
      const defaultStarter = {
        python: `def solve(*args):\n    # Write your Python 3 solution here\n    return None\n`,
        javascript: `function solve(...args) {\n    // Write your JavaScript solution here\n    return null;\n}\n`,
        cpp: `#include <iostream>\n#include <vector>\nusing namespace std;\n\n// Write your C++ solution here\n`,
        c: `#include <stdio.h>\n#include <stdlib.h>\n\n// Write your C solution here\n`,
        java: `import java.util.*;\n\npublic class Solution {\n    // Write your Java solution here\n}\n`
      }[language] || `// Write your solution here\n`;
      setCode(defaultStarter);
    }
    // codeDrafts intentionally omitted: re-running on every keystroke would fight the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problemId, language, problemDetails]);

  const handleRunCode = async () => {
    if (!problemId) return;
    setIsExecuting(true);
    setStdout(null);
    setTestResults(null);

    try {
      // Run against the problem's visible test cases (hidden ones are only used on Submit).
      const visibleTests = (problemDetails?.test_cases || [])
        .filter(tc => !tc.is_hidden)
        .map(tc => ({ name: tc.name, input_data: tc.input_data, expected_output: tc.expected_output }));

      if (visibleTests.length === 0) {
        setStdout("This problem has no sample tests. Use Submit solution to grade it against the full test set.");
        return;
      }

      const res = await api.post(`/execute/`, {
        code,
        language,
        test_cases: visibleTests
      });
      
      const { results } = res.data;
      if (results) {
        setTestResults(results);
      } else {
        setStdout("The server returned no test results. Try again.");
      }
    } catch (err) {
      setStdout(err.response?.data?.error || "Your code could not be run. Check it and your connection, then try again.");
    } finally {
      setIsExecuting(false);
    }
  };

  const handleSubmitProblem = async () => {
    if (!problemId) return;
    setIsSubmitting(true);
    setStdout(null);
    setTestResults(null);

    try {
      const res = await api.post(`/sessions/${sessionId}/submit/`, {
        code,
        language,
        problem_id: problemId,
        finalize: false // Do not terminate the multi-problem exam session
      });
      
      const { status: submitStatus, score, max_score, test_results } = res.data;
      if (test_results) {
        setTestResults(test_results.map(tr => ({
          name: tr.test_case_name,
          input: safeJsonParse(tr.input_data),
          expected: safeJsonParse(tr.expected_output),
          actual: safeJsonParse(tr.actual_output),
          passed: tr.is_passed,
          error: tr.error_message
        })));
      }
      
      toast.success(`Solution submitted: ${String(submitStatus || 'unknown').replace(/_/g, ' ')}, ${score} of ${max_score} points.`);
    } catch (err) {
      toast.error(err.response?.data?.error || "Your solution could not be submitted. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const extensions = [language === 'python' ? python() : javascript({ jsx: true })];

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-lg border border-stone-200 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-stone-200 px-3 py-2">
        <label className="flex items-center gap-2 text-[13px] text-stone-600">
          <Code2 size={15} aria-hidden="true" />
          <span className="sr-only">Language</span>
          <Select value={language} onChange={(e) => setLanguage(e.target.value)} className="h-8 w-36 text-[13px]">
            <option value="python">Python 3</option>
            <option value="javascript">JavaScript</option>
            <option value="c">C</option>
            <option value="cpp">C++</option>
            <option value="java">Java</option>
          </Select>
        </label>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" icon={Play} onClick={handleRunCode} loading={isExecuting} disabled={isSubmitting}>
            {isExecuting ? 'Running…' : 'Run sample tests'}
          </Button>
          <Button size="sm" icon={Send} onClick={handleSubmitProblem} loading={isSubmitting} disabled={isExecuting}>
            {isSubmitting ? 'Submitting…' : 'Submit solution'}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <CodeMirror
          value={code}
          height="100%"
          theme="light"
          extensions={extensions}
          onChange={(val) => {
            setCode(val);
            if (draftKey) setCodeDrafts((prev) => ({ ...prev, [draftKey]: val }));
          }}
          className="h-full font-mono text-[14px]"
          style={{ minHeight: '300px' }}
        />
      </div>

      <div className="h-[25vh] min-h-[180px] overflow-y-auto border-t border-stone-200 bg-stone-50">
        <p className="sticky top-0 border-b border-stone-200 bg-stone-50 px-4 py-2 text-[13px] font-medium text-stone-700">Output</p>
        <div className="p-4 text-[13px]">
          {isExecuting ? (
            <p className="text-stone-500">Running your code against the sample tests…</p>
          ) : (
            <>
              {stdout && (
                <p className="flex items-start gap-2 whitespace-pre-wrap text-amber-900">
                  <AlertTriangle className="mt-0.5 shrink-0" size={15} aria-hidden="true" />{stdout}
                </p>
              )}
              {testResults && testResults.length > 0 && (
                <ul className="space-y-2">
                  {testResults.map((tr, idx) => (
                    <li key={idx} className="rounded-md border border-stone-200 bg-white px-3 py-2.5">
                      <div className="flex items-center justify-between">
                        <p className="font-medium text-stone-900">{tr.name}</p>
                        {tr.passed
                          ? <span className="flex items-center gap-1 text-green-800"><CheckCircle size={14} aria-hidden="true" /> Passed</span>
                          : <span className="flex items-center gap-1 text-red-800"><XCircle size={14} aria-hidden="true" /> Failed</span>}
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-3 font-mono text-xs">
                        <div>
                          <p className="mb-1 font-sans text-stone-500">Expected</p>
                          <pre className="overflow-x-auto rounded bg-stone-50 p-2 text-stone-800">{JSON.stringify(tr.expected)}</pre>
                        </div>
                        <div>
                          <p className="mb-1 font-sans text-stone-500">Your output</p>
                          <pre className="overflow-x-auto rounded bg-stone-50 p-2 text-stone-800">
                            {tr.error ? <span className="text-red-800">{tr.error}</span> : JSON.stringify(tr.actual)}
                          </pre>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {!stdout && !testResults && <p className="text-stone-500">Run your code to see results here.</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
