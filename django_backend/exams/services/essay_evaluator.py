import os
import requests
import json
import urllib.parse
from django.conf import settings
import google.generativeai as genai

def get_gemini_api_key():
    return os.getenv("GEMINI_API_KEY")

def evaluate_subjective_essay(pdf_url_or_path, descriptive_questions=None):
    """
    Retrieves the essay document (PDF or image) from url or local file path,
    and runs a structured evaluation prompt using Gemini 1.5.
    Returns:
        dict: The structured evaluation results.
    """
    api_key = get_gemini_api_key()
    if not api_key:
        raise ValueError("GEMINI_API_KEY environment variable is not configured.")

    genai.configure(api_key=api_key)

    # 1. Resolve and read the document file
    parsed = urllib.parse.urlparse(pdf_url_or_path)
    content_bytes = None
    mime_type = "application/pdf"

    if parsed.scheme in ('http', 'https'):
        # Web URL
        try:
            response = requests.get(pdf_url_or_path, timeout=15)
            response.raise_for_status()
            content_bytes = response.content
        except Exception as e:
            raise IOError(f"Failed to fetch essay PDF from URL: {e}")
    else:
        # Local path resolving
        local_path = pdf_url_or_path
        if not os.path.isabs(local_path):
            local_path = os.path.join(settings.BASE_DIR, local_path)
            
        if not os.path.exists(local_path):
            # Try parsing relative to settings media
            if local_path.startswith('/media/'):
                local_path = os.path.join(settings.MEDIA_ROOT, local_path.replace('/media/', '', 1))
            elif 'media/' in local_path:
                local_path = os.path.join(settings.MEDIA_ROOT, local_path.split('media/')[-1])
        
        if not os.path.exists(local_path):
            # If still not found, check raw upload names
            local_path = os.path.join(settings.MEDIA_ROOT, pdf_url_or_path)

        if not os.path.exists(local_path):
            raise FileNotFoundError(f"Subjective essay file not found locally: {pdf_url_or_path}")

        try:
            with open(local_path, 'rb') as f:
                content_bytes = f.read()
        except Exception as e:
            raise IOError(f"Failed to read local essay file: {e}")

        # Set mime-type based on file extension
        ext = os.path.splitext(local_path)[1].lower()
        if ext in ('.jpg', '.jpeg'):
            mime_type = "image/jpeg"
        elif ext == '.png':
            mime_type = "image/png"

    # 2. Package document for Gemini
    doc_part = {
        'mime_type': mime_type,
        'data': content_bytes
    }

    # 3. Formulate Prompt
    questions_context = ""
    if descriptive_questions:
        questions_context = "\nThe student answered the following specific descriptive questions for this exam:\n"
        for idx, dq in enumerate(descriptive_questions, start=1):
            q_text = dq.get('question_text', '')
            m_marks = dq.get('max_marks', 10)
            model_ans = dq.get('model_answer', '')
            questions_context += f"Question {idx}: {q_text} (Max Marks: {m_marks})\n"
            if model_ans:
                questions_context += f"Suggested Answer / Reference Rubric: {model_ans}\n"
            questions_context += "---\n"
        questions_context += "\nYou MUST evaluate the student's answer sheet against these specific questions. Provide a detailed rubric evaluation, listing feedback and scoring out of the combined maximum marks of the questions. Scale the final 'llm_score' back to out of 100.\n"

    prompt = f"""
You are an expert academic evaluator. Analyze the attached student exam paper (PDF or image).
{questions_context}
Evaluate the submission and output a JSON object matching this schema:
{{
  "llm_score": <an integer between 0 and 100 representing the overall grade>,
  "rubrics_eval": {{
    "relevance": {{
      "score": <integer score out of 10>,
      "out_of": 10,
      "feedback": "<detailed feedback string>"
    }},
    "technical_depth": {{
      "score": <integer score out of 10>,
      "out_of": 10,
      "feedback": "<detailed feedback string>"
    }},
    "clarity_structure": {{
      "score": <integer score out of 10>,
      "out_of": 10,
      "feedback": "<detailed feedback string>"
    }}
  }},
  "grammar_check": {{
    "error_count": <integer count of grammatical/spelling errors found>,
    "corrections": [
       {{"original": "<text>", "correction": "<suggested correction>", "reason": "<explanation>"}}
    ]
  }},
  "detailed_justification": "<a detailed multi-paragraph review explaining the evaluation, strengths, weaknesses, and rationale for the final score>"
}}

Do not return any markdown formatting outside of the JSON object. Output raw JSON only.
"""

    # 4. Invoke Gemini API
    model = genai.GenerativeModel(os.getenv("GEMINI_MODEL", "gemini-2.5-flash"))
    try:
        response = model.generate_content(
            [doc_part, prompt],
            generation_config={"response_mime_type": "application/json"}
        )
        result_dict = json.loads(response.text)
        # Ensure required keys exist
        if not isinstance(result_dict.get('llm_score'), (int, float)):
            # Never substitute a default grade; the caller marks it for faculty review.
            raise ValueError("Gemini response did not include a numeric llm_score.")
        if 'rubrics_eval' not in result_dict:
            result_dict['rubrics_eval'] = {}
        return result_dict
    except Exception as e:
        raise RuntimeError(f"Gemini API generation failed: {e}")
