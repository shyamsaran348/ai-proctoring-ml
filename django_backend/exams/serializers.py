from rest_framework import serializers
from django.contrib.auth.models import User
from django.contrib.auth.hashers import make_password
from .models import (
    Problem, TestCase, ExamSession, Submission, TestResult, Language, ProblemLanguage, UserProfile,
    MCQQuestion, MCQSubmission, Contest, EssaySubmission, DescriptiveQuestion
)

from django.conf import settings
import os

class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)
    role = serializers.CharField(write_only=True, required=False)
    first_name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    last_name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    aadhar_number = serializers.CharField(write_only=True, required=False, allow_blank=True)
    photo = serializers.ImageField(write_only=True, required=False, allow_null=True)
    photo_consent = serializers.BooleanField(write_only=True, required=False, default=False)

    class Meta:
        model = User
        fields = ['username', 'email', 'password', 'role', 'first_name', 'last_name', 'aadhar_number', 'photo',
                  'photo_consent']
        extra_kwargs = {
            'username': {'required': True},
            'email': {'required': True},
        }

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError("A user with this username already exists.")
        return value

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if attrs.get('photo') and not attrs.get('photo_consent'):
            raise serializers.ValidationError(
                {'photo_consent': 'Agree to the storage and use of your reference photo to register with it.'})
        return attrs

    def create(self, validated_data):
        role = validated_data.pop('role', None)
        photo_consent = validated_data.pop('photo_consent', False)
        first_name = validated_data.pop('first_name', '')
        last_name = validated_data.pop('last_name', '')
        aadhar_number = validated_data.pop('aadhar_number', '')
        photo = validated_data.pop('photo', None)

        user = User(
            username=validated_data['username'],
            email=validated_data['email'],
            password=make_password(validated_data['password']),
            first_name=first_name,
            last_name=last_name,
        )
        user.save()

        # Create UserProfile automatically
        profile = UserProfile.objects.create(user=user, aadhar_number=aadhar_number)
        if photo:
            # 1. Save to UserProfile (Standard Django)
            profile.avatar = photo
            if photo_consent:
                from django.utils import timezone
                profile.photo_consent_at = timezone.now()
            profile.save()
            
            # 2. Save strict Reference Copy for Proctoring Verification
            # Path: media/students/{username}/reference.jpg
            try:
                import shutil
                reference_dir = os.path.join(settings.MEDIA_ROOT, 'students', user.username)
                os.makedirs(reference_dir, exist_ok=True)
                
                dest_path = os.path.join(reference_dir, 'reference.jpg')
                
                # Robustness: Copy the file that Django just saved to disk
                if profile.avatar and profile.avatar.path:
                    shutil.copy2(profile.avatar.path, dest_path)
                    print(f"[Register] Copied reference photo to: {dest_path}")
                
            except Exception as e:
                print(f"[RegisterError] Failed to save reference photo: {e}")
        
        # Optionally save role inside profile.bio for now
        if role:
            profile.bio = f"Role: {role}"
            profile.save()

        return user

class TestCaseSerializer(serializers.ModelSerializer):
    # expose a computed is_hidden for the frontend, based on test_type
    is_hidden = serializers.SerializerMethodField()

    class Meta:
        model = TestCase
        fields = ['id', 'name', 'test_type', 'input_data', 'expected_output', 'is_hidden', 'order']

    def get_is_hidden(self, obj):
        return obj.test_type in ('private', 'stress')


class ProblemSerializer(serializers.ModelSerializer):
    test_cases = TestCaseSerializer(many=True, required=False) # Changed from read_only=True
    # provide an initial_code fallback (JS default). You can expand to per-language later.
    initial_code = serializers.SerializerMethodField(read_only=True)
    language_specific_code = serializers.SerializerMethodField(read_only=True)
    time_limit = serializers.IntegerField(source='time_limit_seconds', required=False)

    class Meta:
        model = Problem
        fields = [
            'id', 'title', 'description', 'problem_statement', 'input_format', 'output_format',
            'constraints', 'sample_input', 'sample_output', 'explanation',
            'difficulty', 'points', 'time_limit', 'test_cases', 'initial_code', 'language_specific_code',
            'time_limit_seconds'
        ]
        extra_kwargs = {'time_limit_seconds': {'write_only': True, 'required': False}}

    def create(self, validated_data):
        test_cases_data = validated_data.pop('test_cases', [])
        problem = Problem.objects.create(**validated_data)
        for tc_data in test_cases_data:
            TestCase.objects.create(problem=problem, **tc_data)
        return problem

    def update(self, instance, validated_data):
        test_cases_data = validated_data.pop('test_cases', None)
        instance = super().update(instance, validated_data)
        
        if test_cases_data is not None:
            # Simple sync: delete old and create new (or match by ID if we want to be fancy)
            instance.test_cases.all().delete()
            for tc_data in test_cases_data:
                TestCase.objects.create(problem=instance, **tc_data)
        
        return instance


    def to_representation(self, instance):
        data = super().to_representation(instance)
        # Never ship hidden (private/stress) test cases -- and their expected outputs --
        # to non-faculty clients. Faculty need them for the question editor.
        request = self.context.get('request')
        is_staff = bool(request and request.user and request.user.is_authenticated and request.user.is_staff)
        if not is_staff and isinstance(data.get('test_cases'), list):
            data['test_cases'] = [tc for tc in data['test_cases'] if not tc.get('is_hidden')]
        return data

    def get_initial_code(self, obj):
        # Try to find a ProblemLanguage starter code for javascript, else fallback
        try:
            lang = Language.objects.get(name__iexact='javascript')
            pl = ProblemLanguage.objects.filter(problem=obj, language=lang).first()
            if pl and pl.starter_code:
                return pl.starter_code
        except Language.DoesNotExist:
            pass
        return """\
// Write your code below. Implement a function named `solve`.
function solve(...args) {
  // your logic
  return null;
}
"""

    def get_language_specific_code(self, obj):
        """Return a dictionary of language-specific starter code"""
        language_codes = {}
        
        # Get all ProblemLanguage entries for this problem
        problem_languages = ProblemLanguage.objects.filter(problem=obj)
        
        for pl in problem_languages:
            if pl.starter_code:
                language_codes[pl.language.name] = pl.starter_code
        
        # Add default codes for common languages if not present
        if 'javascript' not in language_codes:
            language_codes['javascript'] = """\
// Write your code below. Implement a function named `solve`.
function solve(...args) {
  // your logic
  return null;
}
"""
        
        if 'python' not in language_codes:
            language_codes['python'] = """\
# Write your code below. Implement a function named `solve`.
def solve(*args):
    # your logic
    return None
"""
        
        return language_codes


class MCQQuestionClientSerializer(serializers.ModelSerializer):
    class Meta:
        model = MCQQuestion
        fields = ['id', 'contest', 'question_text', 'options', 'marks', 'order']

class ExamSessionSerializer(serializers.ModelSerializer):
    problem = ProblemSerializer(read_only=True)
    problem_id = serializers.IntegerField(write_only=True)
    contest_id = serializers.IntegerField(source='contest.id', read_only=True, required=False)
    problems = serializers.SerializerMethodField(read_only=True)
    contest_type = serializers.CharField(source='contest.contest_type', read_only=True, default='coding')
    contest_title = serializers.CharField(source='contest.title', read_only=True, default=None)
    # Server-computed countdown: `time_remaining` holds the allotted duration and is never
    # decremented, so the clock is derived from start_time to survive page reloads.
    seconds_left = serializers.SerializerMethodField(read_only=True)
    is_paused = serializers.BooleanField(read_only=True)
    mcqs = serializers.SerializerMethodField(read_only=True)
    descriptive_questions = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = ExamSession
        fields = [
            'id', 'session_id', 'problem', 'problem_id', 'contest_id', 'problems', 'start_time', 'end_time',
            'time_remaining', 'seconds_left', 'is_paused', 'status', 'is_submitted', 'contest_type', 'contest_title', 'mcqs', 'descriptive_questions'
        ]
        read_only_fields = ['id', 'session_id', 'start_time', 'end_time', 'status', 'is_submitted']

    def get_seconds_left(self, obj):
        return obj.seconds_left()  # excludes time paused by faculty

    def get_problems(self, obj):
        if obj.contest:
            # Keep the order configured in the exam designer (ContestProblem.order)
            ordered = obj.contest.problems.order_by('contestproblem__order', 'id')
            return [{'id': p.id, 'title': p.title} for p in ordered]
        return []

    def get_mcqs(self, obj):
        if obj.contest and obj.contest.contest_type in ['mcq', 'hybrid']:
            return MCQQuestionClientSerializer(obj.contest.mcqs.all().order_by('order'), many=True).data
        return []

    def get_descriptive_questions(self, obj):
        if obj.contest and obj.contest.contest_type in ['descriptive', 'hybrid']:
            return DescriptiveQuestionClientSerializer(obj.contest.descriptive_questions.all().order_by('order'), many=True).data
        return []


class TestResultSerializer(serializers.ModelSerializer):
    test_case_name = serializers.CharField(source='test_case.name', read_only=True)

    class Meta:
        model = TestResult
        fields = [
            'id', 'test_case_name', 'input_data', 'expected_output', 'actual_output',
            'is_passed', 'execution_time', 'error_message'
        ]


class SubmissionSerializer(serializers.ModelSerializer):
    test_results = TestResultSerializer(many=True, read_only=True)
    exam_session = ExamSessionSerializer(read_only=True)
    language = serializers.CharField()  # accept language "name" string from client

    class Meta:
        model = Submission
        fields = [
            'id', 'exam_session', 'problem', 'contest', 'code', 'language',
            'status', 'test_results', 'execution_time', 'memory_used',
            'error_message', 'submitted_at', 'score', 'max_score'
        ]
        read_only_fields = [
            'id', 'status', 'test_results', 'execution_time', 'memory_used',
            'error_message', 'submitted_at', 'score', 'max_score', 'problem', 'contest'
        ]


class CodeExecutionSerializer(serializers.Serializer):
    code = serializers.CharField()
    language = serializers.CharField(default='javascript')
    test_cases = serializers.ListField(child=serializers.DictField(), required=False)


class CodeExecutionResponseSerializer(serializers.Serializer):
    success = serializers.BooleanField()
    results = serializers.ListField(child=serializers.DictField())
    execution_time = serializers.FloatField()
    error_message = serializers.CharField(required=False)
class MCQQuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = MCQQuestion
        fields = ['id', 'contest', 'question_text', 'options', 'correct_option', 'marks', 'order',
                  'explanation', 'difficulty', 'question_type', 'source', 'created_at']
        read_only_fields = ['created_at']

    def validate(self, attrs):
        options = attrs.get('options', getattr(self.instance, 'options', None))
        correct = attrs.get('correct_option', getattr(self.instance, 'correct_option', None))
        if options is not None:
            if not isinstance(options, list) or len(options) < 2 or not all(str(o).strip() for o in options):
                raise serializers.ValidationError({'options': 'Give at least two non-empty options.'})
            if correct is None or not (0 <= int(correct) < len(options)):
                raise serializers.ValidationError({'correct_option': 'Choose which option is correct.'})
        return attrs

class ContestSerializer(serializers.ModelSerializer):
    # The viewing student's own attempt state: 'not_started' | 'active' | 'completed'
    my_status = serializers.SerializerMethodField(read_only=True)
    participants_count = serializers.SerializerMethodField(read_only=True)
    # 'upcoming' | 'open' | 'closed': the faculty switch combined with the time window.
    availability = serializers.SerializerMethodField(read_only=True)
    question_counts = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Contest
        fields = [
            'id', 'title', 'description', 'rules', 'start_time', 'end_time',
            'duration_minutes', 'status', 'contest_type', 'visibility',
            'enable_proctoring', 'require_webcam', 'require_microphone', 'lock_browser',
            'created_at', 'updated_at', 'my_status', 'participants_count', 'availability',
            'question_counts',
        ]
        read_only_fields = ['created_at', 'updated_at']
        # Instructions are optional in the exam form.
        extra_kwargs = {'description': {'required': False, 'allow_blank': True}}

    def validate(self, attrs):
        start = attrs.get('start_time', getattr(self.instance, 'start_time', None))
        end = attrs.get('end_time', getattr(self.instance, 'end_time', None))
        duration = attrs.get('duration_minutes', getattr(self.instance, 'duration_minutes', None))
        if start and end and end <= start:
            raise serializers.ValidationError({'end_time': 'The exam must close after it opens.'})
        if duration is not None and not (1 <= int(duration) <= 24 * 60):
            raise serializers.ValidationError({'duration_minutes': 'Duration must be between 1 minute and 24 hours.'})
        return attrs

    def get_availability(self, obj):
        return obj.availability()

    def get_question_counts(self, obj):
        return {
            'coding': obj.problems.count(),
            'mcq': obj.mcqs.count(),
            'descriptive': obj.descriptive_questions.count(),
        }

    def get_my_status(self, obj):
        viewer = self.context.get('viewer')
        if not viewer or viewer.is_staff:
            return None
        sessions = obj.exam_sessions.filter(student=viewer)
        if sessions.filter(status='completed').exists():
            return 'completed'
        if sessions.filter(status='active').exists():
            return 'active'
        return 'not_started'

    def get_participants_count(self, obj):
        return obj.participants.filter(is_active=True).count()


class EssaySubmissionSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source='student.username', read_only=True)

    class Meta:
        model = EssaySubmission
        fields = ['id', 'exam_session', 'student_name', 'pdf_file_url', 'llm_score', 'evaluation_rubric', 'submitted_at']
        read_only_fields = ['id', 'student_name', 'submitted_at']


class DescriptiveQuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = DescriptiveQuestion
        fields = ['id', 'contest', 'question_text', 'max_marks', 'model_answer', 'order', 'created_at']
        read_only_fields = ['created_at']


class DescriptiveQuestionClientSerializer(serializers.ModelSerializer):
    class Meta:
        model = DescriptiveQuestion
        fields = ['id', 'question_text', 'max_marks', 'order']
