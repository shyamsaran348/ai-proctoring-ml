import os
import sys
import django

# Set up django environment
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "coding_exam_system.settings")
django.setup()

from django.contrib.auth.models import User
from exams.models import ExamSession, EssaySubmission
from rest_framework.test import APIClient
from django.test.utils import override_settings

@override_settings(ALLOWED_HOSTS=['*'])
def test_essay_api():
    print("--- Verifying EssaySubmission API Endpoints via DRF APIClient ---")
    client = APIClient()
    
    # 1. Fetch or create a student user
    student, created = User.objects.get_or_create(username="test_student_essay", defaults={"email": "essay@example.com"})
    
    # 2. Fetch or create an ExamSession
    session = ExamSession.objects.filter(student=student).first()
    if not session:
        import uuid
        session = ExamSession.objects.create(
            session_id=str(uuid.uuid4()),
            student=student,
            status="active"
        )
    
    print(f"Testing session: {session.session_id}")
    
    # Ensure any existing essay submissions are deleted first to start clean
    session.essay_submissions.all().delete()
    
    # 3. Test POST upload_essay
    post_url = f"/api/sessions/{session.session_id}/upload_essay/"
    payload = {"pdf_file_url": "https://s3.amazonaws.com/ai-proctor-essays/student/essay1.pdf"}
    
    print("Sending POST request to upload_essay...")
    response = client.post(post_url, payload, format='json')
    print(f"POST Response status: {response.status_code}")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}"
    data = response.json()
    assert data['ok'] is True
    print(f"POST returned score: {data['score']}")
    
    # 4. Test GET upload_essay
    print("Sending GET request to upload_essay...")
    response = client.get(post_url, format='json')
    print(f"GET Response status: {response.status_code}")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}"
    data = response.json()
    assert data['pdf_file_url'] == "https://s3.amazonaws.com/ai-proctor-essays/student/essay1.pdf"
    print(f"GET returned essay: {data}")
    
    # 5. Test PUT/PATCH upload_essay (faculty grade override)
    print("Sending PATCH request to override grade...")
    override_rubric = data['evaluation_rubric']
    override_rubric['detailed_justification'] = "Faculty has adjusted the score bounds."
    patch_payload = {
        "llm_score": 98,
        "evaluation_rubric": override_rubric
    }
    response = client.patch(post_url, patch_payload, format='json')
    print(f"PATCH Response status: {response.status_code}")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}"
    data = response.json()
    assert data['llm_score'] == 98
    assert data['evaluation_rubric']['detailed_justification'] == "Faculty has adjusted the score bounds."
    print("✅ E2E API Verification asserts passed successfully!")

if __name__ == "__main__":
    test_essay_api()
