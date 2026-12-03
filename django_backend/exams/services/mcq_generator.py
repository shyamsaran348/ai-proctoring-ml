"""
Generate multiple-choice questions from an uploaded reference document with Gemini.

Raises on any failure (missing key, unsupported file, API error, malformed reply);
the caller decides what to do instead. Replies are validated strictly so a malformed
question is never written to the question bank.
"""
import json
import os

SUPPORTED_MIME = {
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".md": "text/plain",
}


def gemini_available():
    return bool(os.getenv("GEMINI_API_KEY"))


def _validate(items, count):
    if not isinstance(items, list) or not items:
        raise ValueError("Gemini reply did not contain a list of questions.")
    questions = []
    for item in items[:count]:
        text = str(item.get("text", "")).strip()
        options = item.get("options")
        correct = item.get("correct")
        marks = item.get("marks", 1)
        if not text or not isinstance(options, list) or len(options) < 2:
            raise ValueError("Gemini returned a question without text or with fewer than 2 options.")
        options = [str(o).strip() for o in options]
        if not isinstance(correct, int) or not (0 <= correct < len(options)):
            raise ValueError("Gemini returned a question with an invalid correct-option index.")
        marks = int(marks) if isinstance(marks, (int, float)) and 1 <= marks <= 10 else 1
        questions.append({"text": text, "options": options, "correct": correct, "marks": marks})
    return questions


def generate_mcqs_from_document(file_name, content_bytes, count=5):
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured.")

    ext = os.path.splitext(file_name)[1].lower()
    mime = SUPPORTED_MIME.get(ext)
    if not mime:
        raise ValueError("AI generation supports PDF or plain-text reference documents.")

    import google.generativeai as genai

    genai.configure(api_key=api_key)
    model = genai.GenerativeModel(os.getenv("GEMINI_MODEL", "gemini-2.5-flash"))
    prompt = (
        f"Write {count} multiple-choice exam questions that test understanding of the attached "
        "reference material. Use only facts stated in the material. Each question must have exactly "
        "4 options with exactly one correct answer. Respond with raw JSON only, in this form: "
        '{"questions": [{"text": "...", "options": ["...", "...", "...", "..."], '
        '"correct": <0-based index of the correct option>, "marks": <1-5>}]}'
    )
    response = model.generate_content(
        [{"mime_type": mime, "data": content_bytes}, prompt],
        generation_config={"response_mime_type": "application/json"},
    )
    data = json.loads(response.text)
    return _validate(data.get("questions") if isinstance(data, dict) else data, count)
