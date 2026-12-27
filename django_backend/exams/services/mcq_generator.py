"""
Draft multiple-choice questions from a teacher's notes (pasted text and/or a PDF or text
document) with Gemini.

The drafts are returned for the teacher to review; nothing here writes to the database.
Every reply is validated strictly, so a malformed question never reaches the review
screen. Raises AIUnavailable when no API key is configured and GenerationError for any
other failure; the caller turns those into user-facing messages.
"""
import json
import os
import re

SUPPORTED_MIME = {
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".md": "text/plain",
}

DIFFICULTIES = ("easy", "medium", "hard")

# Shown to faculty in the generator form and sent to the model as the definition.
QUESTION_TYPES = {
    "recall": "Recall: a fact, term or definition stated in the notes.",
    "conceptual": "Conceptual: why or how something works; tests understanding, not memorisation.",
    "application": "Application: a short scenario where the student applies a concept to a new case.",
    "analysis": "Analysis: compare, contrast or reason about trade-offs, causes or consequences.",
    "code": "Code reading: predict the output or behaviour of a short code snippet in the question text.",
}

MAX_COUNT = 30
MAX_NOTES_CHARS = 60_000
OPTION_COUNT = 4


class AIUnavailable(RuntimeError):
    """No Gemini API key is configured."""


class GenerationError(RuntimeError):
    """The model could not produce usable questions."""


def ai_configured():
    return bool(os.getenv("GEMINI_API_KEY"))


def _norm(text):
    return re.sub(r"\W+", " ", str(text).lower()).strip()


def _difficulty_instruction(difficulty, count):
    if difficulty == "mixed":
        return (f"Spread the {count} questions across difficulty levels: roughly a third easy, "
                "a third medium and a third hard.")
    return f"Every question must be {difficulty} for a student who has studied the notes."


def build_prompt(*, count, difficulty, question_types, focus, avoid):
    types = "\n".join(f"- {key}: {QUESTION_TYPES[key]}" for key in question_types)
    lines = [
        f"Write {count} multiple-choice exam questions based only on the reference notes provided.",
        "",
        "Question types to use (distribute the questions across them):",
        types,
        "",
        _difficulty_instruction(difficulty, count),
        "Difficulty guide: easy = direct recall of one idea; medium = combine or apply ideas; "
        "hard = multi-step reasoning or a subtle distinction.",
        "",
        "Rules:",
        f"- Exactly {OPTION_COUNT} options, exactly one of them correct.",
        "- Distractors must be plausible to a student who half-understands the topic; no joke options.",
        "- Do not use 'All of the above', 'None of the above' or options that overlap in meaning.",
        "- Use only facts stated in or directly implied by the notes. Never test trivia from outside them.",
        "- Keep the question stem self-contained and unambiguous; avoid negatives like 'Which is NOT' "
        "unless essential.",
        "- Vary which option position is correct.",
        "- The explanation (1-2 sentences) says why the correct option is right, in terms of the notes.",
        "- Only use the 'code' type when the notes contain code or a programming concept.",
    ]
    if focus:
        lines += ["", "Teacher's instructions (follow these):", focus.strip()]
    if avoid:
        sample = "\n".join(f"- {t[:200]}" for t in avoid[:60])
        lines += ["", "Do not repeat or closely paraphrase these existing questions:", sample]
    lines += [
        "",
        "Respond with raw JSON only, in this form:",
        '{"questions": [{"text": "...", "options": ["...", "...", "...", "..."], '
        '"correct": <0-based index>, "explanation": "...", '
        f'"difficulty": "easy|medium|hard", "type": "{"|".join(question_types)}"}}]}}',
    ]
    return "\n".join(lines)


def validate_questions(items, *, count, difficulty, question_types, avoid=()):
    """Keep well-formed, non-duplicate questions; raise if none survive."""
    if not isinstance(items, list):
        raise GenerationError("The AI reply did not contain a list of questions.")
    seen = {_norm(t) for t in avoid}
    questions = []
    for item in items:
        if not isinstance(item, dict):
            continue
        text = str(item.get("text", "")).strip()
        options = item.get("options")
        correct = item.get("correct")
        explanation = str(item.get("explanation", "")).strip()
        if not text or not isinstance(options, list) or len(options) != OPTION_COUNT:
            continue
        options = [str(o).strip() for o in options]
        if not all(options) or len({_norm(o) for o in options}) != OPTION_COUNT:
            continue
        if isinstance(correct, bool) or not isinstance(correct, int) or not (0 <= correct < OPTION_COUNT):
            continue
        key = _norm(text)
        if not key or key in seen:
            continue
        seen.add(key)
        level = str(item.get("difficulty", "")).lower()
        if difficulty != "mixed":
            level = difficulty
        elif level not in DIFFICULTIES:
            level = "medium"
        qtype = str(item.get("type", "")).lower()
        if qtype not in question_types:
            qtype = question_types[0]
        questions.append({
            "question_text": text,
            "options": options,
            "correct_option": correct,
            "explanation": explanation,
            "difficulty": level,
            "question_type": qtype,
        })
        if len(questions) == count:
            break
    if not questions:
        raise GenerationError("The AI reply had no usable questions. Try again or add more detail to the notes.")
    return questions


def generate_mcq_drafts(*, notes="", document=None, count=10, difficulty="mixed",
                        question_types=("conceptual", "application"), focus="", avoid=()):
    """Return up to `count` validated question drafts.

    `document` is an optional (file_name, bytes) pair; `avoid` holds question texts that
    must not be repeated (for example, questions already in the exam).
    """
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise AIUnavailable("GEMINI_API_KEY is not configured.")

    parts = []
    if document:
        name, data = document
        mime = SUPPORTED_MIME.get(os.path.splitext(name)[1].lower())
        if not mime:
            raise GenerationError("Upload a PDF, .txt or .md file.")
        parts.append({"mime_type": mime, "data": data})
    if notes.strip():
        parts.append("Reference notes:\n<<<\n" + notes.strip()[:MAX_NOTES_CHARS] + "\n>>>")
    if not parts:
        raise GenerationError("Add notes or a document to generate questions from.")

    question_types = [t for t in question_types if t in QUESTION_TYPES] or ["conceptual"]
    prompt = build_prompt(count=count, difficulty=difficulty, question_types=question_types,
                          focus=focus, avoid=list(avoid))

    import google.generativeai as genai

    genai.configure(api_key=api_key)
    model = genai.GenerativeModel(os.getenv("GEMINI_MODEL", "gemini-2.5-flash"))
    try:
        response = model.generate_content(
            parts + [prompt],
            generation_config={"response_mime_type": "application/json", "temperature": 0.7},
        )
        data = json.loads(response.text)
    except json.JSONDecodeError as e:
        raise GenerationError("The AI reply was not valid JSON. Try again.") from e
    except Exception as e:  # network, quota, safety block, invalid key
        raise GenerationError(f"The AI service returned an error: {e}") from e

    items = data.get("questions") if isinstance(data, dict) else data
    return validate_questions(items, count=count, difficulty=difficulty,
                              question_types=question_types, avoid=avoid)


def draft_explanation(*, question_text, options, correct_option):
    """One or two sentences on why the correct option is right (for hand-written questions)."""
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise AIUnavailable("GEMINI_API_KEY is not configured.")
    letters = "ABCDEFGH"
    listed = "\n".join(f"{letters[i]}. {o}" for i, o in enumerate(options))
    prompt = (
        "You are helping a teacher write feedback for a multiple-choice exam question.\n"
        f"Question: {question_text}\nOptions:\n{listed}\n"
        f"The correct answer is {letters[correct_option]}.\n\n"
        "In one or two plain sentences, explain why that answer is correct, and if useful, "
        "the misconception behind the most tempting wrong option. Do not restate the question. "
        "Respond with raw JSON only: {\"explanation\": \"...\"}"
    )
    import google.generativeai as genai
    genai.configure(api_key=api_key)
    model = genai.GenerativeModel(os.getenv("GEMINI_MODEL", "gemini-2.5-flash"))
    try:
        response = model.generate_content(
            prompt, generation_config={"response_mime_type": "application/json", "temperature": 0.3})
        text = str(json.loads(response.text).get("explanation", "")).strip()
    except Exception as e:  # bad JSON, network, quota, safety block
        raise GenerationError(f"The AI service returned an error: {e}") from e
    if not text:
        raise GenerationError("The AI reply was empty. Try again.")
    return text[:1000]
