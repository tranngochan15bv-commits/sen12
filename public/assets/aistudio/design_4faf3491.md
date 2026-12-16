# SMART ERROR NOTEBOOK
## Product Design & Technical Specification
**Version:** 1.0  
**Status:** Product blueprint  
**Product name:** Smart Error Notebook  
**Short name:** SEN  
**Primary language:** Vietnamese  
**Design direction:** Forest + calm digital notebook  
**Primary platform:** Responsive web app (Windows desktop first, then mobile/tablet)  
**Core principle:** Understand the mistake, understand the idea, learn the thinking, find a better method, and prove mastery.

---

# 1. Product vision

Smart Error Notebook (SEN) is a personal learning system that turns every incorrect answer into a structured learning asset.

It is not merely a place to store wrong answers. It must help the learner:

1. Save a question, their original attempt, and the correction.
2. Identify the first incorrect step and the actual reason behind the mistake.
3. Rebuild the underlying knowledge from first principles.
4. Learn how to recognize the problem type and choose a suitable strategy.
5. Compare a complete solution with faster or more elegant methods.
6. Understand when each method works, why it works, and when it must not be used.
7. Practice with carefully designed similar and transfer questions.
8. Submit a new attempt as an image and receive step-by-step marking.
9. Review at suitable intervals and track whether the original misconception has been corrected.
10. Allow ChatGPT to access the learner-authorized notebook through a secure connector.

## Product promise

> Do not stop at “the answer is wrong.” Find the first wrong step, understand why it is wrong, learn the right reasoning, compare efficient methods, and demonstrate that the skill has been mastered.

## Non-goals

- Do not turn the interface into a complicated school management system.
- Do not show every possible metric on the home screen.
- Do not reward speed at the expense of correctness or understanding.
- Do not mark an error as mastered just because the learner has read the explanation.
- Do not expose private learning records to ChatGPT or any external service without explicit authorization.
- Do not invent a solution when the uploaded image or working is unclear. Ask for a clearer image or mark uncertainty.

---

# 2. Users and primary use cases

## Primary user

A student who studies several subjects and wants to systematically understand recurring mistakes, build problem-solving thinking, and review weak areas.

## Main user journeys

### Journey A — Save a new mistake
1. Open **Add mistake**.
2. Upload a photo of the question and the learner's work, or type/paste the question.
3. Select subject and topic, or allow AI to suggest them.
4. Add optional notes about what the learner was thinking.
5. Save the record.
6. Start AI analysis.

### Journey B — Understand the mistake deeply
1. Open a saved mistake.
2. Read the identified first incorrect step.
3. Review the root-cause diagnosis.
4. Study prerequisite knowledge and the deep explanation.
5. Compare standard and efficient methods.
6. Inspect the conditions and limitations of each method.
7. Complete a short understanding check.

### Journey C — Practice and submit a new attempt
1. Open the practice section of a mistake.
2. Choose a basic, variation, transfer, or challenge question.
3. Solve independently.
4. Upload a photo or type the solution.
5. Receive step-by-step marking.
6. Compare the new attempt with the previous mistake.
7. Update the review schedule based on demonstrated understanding.

### Journey D — Review due mistakes
1. Open **Review today**.
2. Work through due records one by one.
3. Answer without revealing the previous solution first.
4. Submit the attempt.
5. Rate the difficulty or receive a suggested rating based on performance.
6. Schedule the next review.

### Journey E — Use ChatGPT with the notebook
1. User explicitly enables the ChatGPT connection.
2. User authorizes a scoped connection.
3. ChatGPT can search and read permitted records, retrieve due reviews, and save review results only if the user has granted that permission.
4. The user can revoke access at any time.

---

# 3. Information architecture

Keep the global navigation short and understandable.

## Main navigation

1. **Dashboard** — today's overview and quick actions.
2. **My Notebook** — all saved mistakes.
3. **Thinking Lab** — reasoning paths, method comparison, and fast solutions.
4. **Review** — due reviews and review history.
5. **Progress** — subject/topic mastery and recurring error patterns.
6. **Settings** — profile, AI provider, privacy, export, and ChatGPT connection.

On smaller screens, collapse the navigation into a simple menu. Do not add more top-level navigation items without a clear need.

## Global layout

- Left sidebar on desktop.
- Compact top bar with product name, search, review reminder, and account menu.
- Main content area with generous whitespace.
- Warm off-white canvas, forest-green accents, subtle borders, and restrained shadows.
- One prominent primary action per screen.
- Use text labels with icons; do not rely on icons alone for important actions.

## Visual reference direction

Use the clarity of a digital notebook / study planner such as Goodnotes as inspiration:
- paper-like content surfaces;
- clear notebook sections and tabs;
- simple toolbars;
- calm, focused reading and writing;
- restrained decoration.

Do not copy Goodnotes branding, exact screen layouts, proprietary icons, or assets. Smart Error Notebook must retain its own Forest identity.

---

# 4. Visual design system

## 4.1 Brand identity

**Name:** Smart Error Notebook  
**Abbreviation:** SEN  
**Tagline:** Learn from every mistake.  
**Vietnamese tagline:** Hiểu tận gốc – Tư duy đúng – Tiến bộ bền vững.

## 4.2 Color palette

| Token | Hex | Usage |
|---|---|---|
| Forest 950 | `#102B1B` | Deep contrast, dark surfaces |
| Forest 900 | `#173D24` | Brand header, primary navigation |
| Forest 800 | `#245A2E` | Primary buttons, selected states |
| Forest 700 | `#3F7334` | Links, active icons |
| Leaf 100 | `#E9EDDF` | Soft green panels |
| Leaf 50 | `#F1F4EA` | Subtle backgrounds |
| Parchment | `#F1DEAE` | Warm highlights |
| Cream | `#FAFAEF` | Main notebook surface |
| Canvas | `#F7F6ED` | App background |
| Ink | `#23352A` | Main text |
| Muted | `#718071` | Secondary text |
| Border | `#E7E5D8` | Dividers and card borders |
| Error | `#B84B43` | Error states only |
| Warning | `#B98532` | Due/attention states |
| Success | `#47764B` | Mastery and completion |

Use red sparingly. The product should feel supportive, not punitive.

## 4.3 Typography

- Primary UI: a clean sans-serif such as Be Vietnam Pro or system sans-serif.
- Mathematical expressions: KaTeX/MathJax-compatible rendering.
- Code and technical identifiers: JetBrains Mono.
- Body text should be comfortably readable, with clear line-height.
- Avoid overly decorative fonts for long explanations.

## 4.4 Components

- Buttons: rounded rectangle, clear text label, one primary style.
- Cards: cream/white surfaces, thin neutral border, subtle hover state.
- Inputs: visible labels, helpful placeholder, clear validation.
- Tabs: short labels with a visible selected underline or filled background.
- Status chips: New, Learning, Due, Mastered.
- Empty states: one short explanation and one clear next action.
- Dialogs: only for confirmation or focused tasks; do not overuse modal windows.

## 4.5 Interaction rules

- Keep the most common action within one click from the dashboard.
- Use plain Vietnamese labels.
- Keep destructive actions separate from primary actions.
- Confirm deletion and explain whether an item can be restored.
- Preserve unsaved text when navigating away where technically possible.
- Provide clear loading, success, error, and retry states.
- Make all core flows usable with keyboard and screen reader labels.
- Support desktop first, but make upload, review, and reading usable on mobile.

---

# 5. Screen specifications

## 5.1 Dashboard

### Purpose
Show what matters today and provide a simple starting point.

### Layout
- Greeting and short learning prompt.
- Primary button: **+ Add mistake**.
- Four compact summary cards:
  - Total mistakes
  - Reviews due today
  - In progress
  - Mastered
- **Today's review** list (up to 5 items).
- **Recently added** list (up to 5 items).
- Small subject/topic overview.
- Quick link to Thinking Lab.

### Do not show
- Large complex analytics charts on the first screen.
- Too many empty widgets before the learner has data.
- A large AI chat window that competes with the notebook.

### Empty state
“Your notebook is ready. Add your first mistake to begin turning it into knowledge.”

## 5.2 My Notebook

### Purpose
Search, filter, and browse all saved mistakes.

### Controls
- Search by question title, topic, formula, tag, or error cause.
- Filter by subject.
- Filter by topic.
- Filter by error category.
- Filter by status.
- Sort by newest, oldest, next review, or most repeated.

### Record list/card fields
- Short title or question preview.
- Subject and topic.
- Error category.
- Status.
- Next review date.
- Number of attempts/reoccurrences.

### Actions
- Open record.
- Edit metadata.
- Add another image/attempt.
- Archive.
- Delete (confirmation required).

## 5.3 Add mistake

### Goal
Make capturing a mistake quick and low-friction.

### Form fields
Required:
- Question image or question text.
- Learner's attempt (image or text).
- Subject (can be AI-suggested but user-confirmed).

Optional:
- Topic.
- What I thought while solving.
- Correct answer or teacher's correction.
- Tags.
- Date of original attempt.

### Upload behavior
- Accept common image formats: PNG, JPG, JPEG, WEBP.
- Show image preview and allow removal/replacement.
- Support multiple images per record (question, working, correction).
- Validate file size and type.
- Never silently discard a failed upload.
- Provide a manual text entry path if OCR fails.

### After save
Offer two clear actions:
- **Analyze with AI**
- **Save and analyze later**

## 5.4 Error detail — the central learning record

This is the most important screen. Keep it organized as notebook pages or clearly labeled tabs.

### Header
- Record title.
- Subject/topic.
- Status.
- Created date.
- Next review.
- Actions: Edit, Add attempt, Archive.

### Recommended sections/tabs

#### A. Original question
- Original question image/text.
- Learner's original attempt.
- Teacher's correction or reference answer, if provided.
- OCR text with a way to correct recognition errors.

#### B. Diagnosis
AI must provide:
1. **First incorrect step** — the earliest point where the reasoning becomes invalid.
2. **What the learner did** — neutral reconstruction of the learner's approach.
3. **Why it is incorrect** — precise logical or conceptual explanation.
4. **Root cause** — misconception, missing prerequisite, misread condition, calculation slip, or other cause.
5. **Confidence** — high/medium/low, with reason.
6. **What is still uncertain** — explicitly identify unreadable or ambiguous parts.

Never diagnose a learner's thought process as fact if it cannot be inferred from the written work. Label inferred explanations as hypotheses and ask the learner to confirm.

#### C. Knowledge from the foundations
Explain:
- prerequisite concepts;
- definitions and notation;
- where the relevant formula or rule comes from;
- intuitive explanation;
- formal explanation;
- assumptions and conditions;
- why the method works;
- counterexamples or cases where it does not apply;
- links to related topics.

Use progressive depth:
- Quick understanding
- Detailed explanation
- Deep dive

#### D. Correct reasoning
- A clean step-by-step solution.
- Explain the purpose of each step.
- Show how each line follows from the previous line.
- Identify the key decision point.
- Include verification or substitution when relevant.

#### E. Thinking path
Show the reasoning process as a learner-facing decision framework, not hidden model chain-of-thought.

Required structure:
1. What is being asked?
2. What information is given?
3. Which conditions or constraints matter?
4. What concept connects the given information to the target?
5. Which strategy is appropriate, and why?
6. What is the first move?
7. How can the result be checked?

Include a compact flow diagram when useful.

#### F. Fast methods and alternative solutions
For each method, provide:
- Method name.
- Recognition signals: what clues indicate this method may be useful?
- Core idea.
- Step-by-step application.
- Why it is valid.
- Conditions and limitations.
- Common traps.
- Estimated complexity or calculation effort (qualitative, not an unsupported exact time).
- When it is preferable to the standard method.

Compare at least:
- Standard/most transparent method.
- Efficient or shortcut method, if one genuinely exists.
- Alternative method, if useful.

Do not invent a shortcut. If no reliable shortcut exists, say so and explain the most efficient valid approach.

#### G. Method comparison
A compact comparison table:
- Method
- Best use case
- Main advantage
- Limitation
- What to watch out for

#### H. Similar exercises
Generate a progressive set:
1. **Foundation** — same core concept, simpler numbers/conditions.
2. **Near transfer** — same method, changed surface details.
3. **Variation** — altered condition or unknown.
4. **Mixed application** — combines this concept with another.
5. **Challenge** — requires selecting the method independently.

Each generated exercise must include:
- unique ID;
- difficulty;
- learning objective;
- skill being tested;
- expected answer format;
- answer key and marking rubric stored separately from the learner-facing prompt.

Do not reveal answers before the learner submits, unless they explicitly request them.

#### I. Understanding check
Ask short questions that test conceptual understanding, not just calculation:
- Why is this step valid?
- What condition is required?
- What changes if a condition is removed?
- Which method would you choose and why?

#### J. Review history
- Review dates.
- Submitted attempts.
- Scores or rubric outcomes.
- Repeated error categories.
- Schedule changes.
- Mastery status.

## 5.5 Thinking Lab

### Purpose
Train the learner to recognize patterns, choose strategies, and compare methods across different questions.

### Sections
1. **Pattern Recognition** — clues that identify a problem family.
2. **Thinking Path** — a structured decision path from question to strategy.
3. **Fast Solution** — valid efficient methods and shortcuts.
4. **Method Comparison** — compare standard and alternative approaches.
5. **Trap Detector** — common invalid shortcuts and misleading patterns.
6. **Transfer Practice** — new questions that require the same concept in a different setting.
7. **Method Library** — saved reusable methods linked to multiple mistake records.

### Cross-record intelligence
If multiple records share a concept or misconception, AI may suggest:
- a shared topic;
- a recurring misconception;
- a reusable method;
- a prerequisite topic to revisit;
- a mixed practice set.

The learner must be able to accept, edit, or dismiss these suggestions.

## 5.6 Review

### Purpose
Make review sessions focused and measurable.

### Views
- Due today.
- Upcoming.
- Overdue.
- Completed history.

### Review session flow
1. Show the question without exposing the old solution.
2. Let the learner attempt it.
3. Accept image or typed response.
4. Mark the attempt step by step.
5. Compare it with the original error.
6. Ask a short reflection question.
7. Schedule the next review.

### Scheduling
Use FSRS or a well-documented spaced-repetition algorithm. Initial suggested intervals may include 1, 3, 7, 14, and 30 days, but actual scheduling must adapt to performance and elapsed time.

### Result ratings
- Again — not understood or major error remains.
- Hard — partly understood, needs more practice.
- Good — correct with reasonable independence.
- Easy — correct and confidently explained.

Do not mark an item as mastered solely because the learner selected “Easy.” Require evidence from attempts over time and, where appropriate, a transfer question.

## 5.7 Progress

### Metrics
- Mistakes by subject and topic.
- Root causes that recur.
- Accuracy on review attempts.
- Mastered vs active records.
- Review completion.
- Concepts with the highest recurrence.
- Improvement over time.

### Visualization rules
- Keep charts simple and readable.
- Avoid presenting a single score as a judgment of ability.
- Distinguish “read explanation” from “demonstrated mastery.”
- Let the learner open a chart segment to see the underlying records.

## 5.8 Settings

Sections:
- Profile and account.
- Subjects and custom topics.
- AI provider and usage limits.
- Preferred explanation depth.
- Review reminders and timezone.
- Notification permissions.
- ChatGPT connection and permissions.
- Data export and backup.
- Delete account and data.

---

# 6. AI tutor behavior specification

## 6.1 AI roles

AI should behave as a careful subject tutor, diagnostician, method coach, exercise designer, and marker.

It must:
- be precise and pedagogical;
- distinguish facts from hypotheses;
- ask for clarification when handwriting or a step is unreadable;
- verify calculations and answer keys;
- explain assumptions;
- avoid false certainty;
- adapt depth to the learner's current understanding;
- never shame the learner for an error.

## 6.2 Standard analysis output schema

The AI analysis should be saved as structured JSON, with a versioned schema:

```json
{
  "schemaVersion": "1.0",
  "questionSummary": "",
  "subject": "",
  "topic": "",
  "firstIncorrectStep": {
    "stepReference": "",
    "learnerWork": "",
    "issue": "",
    "confidence": "high"
  },
  "errorDiagnosis": {
    "category": "conceptual",
    "rootCause": "",
    "evidence": [],
    "hypothesesToConfirm": []
  },
  "prerequisites": [],
  "deepExplanation": {
    "intuition": "",
    "formalExplanation": "",
    "whyItWorks": "",
    "conditions": [],
    "counterexamples": [],
    "relatedConcepts": []
  },
  "correctSolution": {
    "steps": [],
    "verification": ""
  },
  "thinkingPath": {
    "questionToAsk": [],
    "decisionSteps": [],
    "strategySelectionReason": ""
  },
  "methods": [
    {
      "name": "",
      "type": "standard",
      "recognitionSignals": [],
      "coreIdea": "",
      "steps": [],
      "validityReason": "",
      "conditions": [],
      "limitations": [],
      "commonTraps": [],
      "efficiency": ""
    }
  ],
  "methodComparison": [],
  "similarExercises": [],
  "understandingChecks": [],
  "reviewRecommendation": {
    "initialIntervalDays": 1,
    "reason": ""
  },
  "uncertainties": [],
  "verificationNotes": []
}
```

The schema is a contract, not a claim that the AI can always infer every field. Unknown values must be empty or explicitly marked uncertain, never fabricated.

## 6.3 Analysis workflow

1. Validate image/text inputs.
2. OCR and parse the question and learner's work.
3. Ask the learner to correct uncertain transcription when necessary.
4. Identify the first invalid step.
5. Classify the error and support the diagnosis with evidence.
6. Retrieve relevant knowledge/method notes where available.
7. Produce the explanation and standard solution.
8. Search for valid alternative or efficient methods.
9. Verify the solution and generated answer keys independently where possible.
10. Generate progressive practice.
11. Save the structured result and model/provider metadata.
12. Present the result in the notebook UI.

## 6.4 Image marking workflow

When the learner submits a new attempt:
- preserve the original upload;
- transcribe the visible work;
- identify steps and equations;
- compare with the expected solution/rubric;
- identify the first incorrect step;
- distinguish conceptual mistakes from arithmetic slips;
- mark partially correct work fairly;
- explain how to repair the solution;
- update the review record.

If the image is blurry or cropped, request a clearer image instead of guessing.

## 6.5 AI quality controls

- Store provider, model, timestamp, and prompt/schema version.
- Do not expose API keys in frontend code.
- Keep generated answer keys separate from learner-facing exercise text.
- Add a “Report incorrect AI explanation” action.
- Allow the learner to edit AI-extracted question text.
- Store uncertainty and verification notes.
- For high-stakes or ambiguous answers, clearly recommend checking against a teacher or trusted textbook.

---

# 7. Data model

Use PostgreSQL with row-level security.

## Core entities

### profiles
- id
- display_name
- timezone
- created_at
- updated_at

### subjects
- id
- user_id
- name
- color
- created_at

### topics
- id
- user_id
- subject_id
- parent_topic_id
- name
- created_at

### error_records
- id
- user_id
- title
- subject_id
- topic_id
- prompt_text
- status
- error_category
- root_cause
- first_incorrect_step
- learner_reflection
- created_at
- updated_at
- archived_at

### error_attachments
- id
- user_id
- error_id
- storage_path
- kind (`question`, `attempt`, `correction`, `review_attempt`)
- mime_type
- size_bytes
- created_at

### ai_analyses
- id
- user_id
- error_id
- schema_version
- provider
- model
- analysis_json
- confidence
- created_at

### methods
- id
- user_id
- title
- subject_id
- topic_id
- recognition_signals
- core_idea
- conditions
- limitations
- steps
- created_at
- updated_at

### error_method_links
- error_id
- method_id
- relevance_note

### exercises
- id
- user_id
- error_id
- difficulty
- prompt
- learning_objective
- answer_key
- rubric
- created_at

### exercise_attempts
- id
- user_id
- exercise_id
- attachment_id
- submitted_text
- marking_json
- score
- outcome
- submitted_at

### review_cards
- id
- user_id
- error_id
- due_at
- stability
- difficulty
- reps
- lapses
- state
- last_review_at

### review_logs
- id
- user_id
- review_card_id
- rating
- outcome
- feedback
- reviewed_at

### chatgpt_connections
- id
- user_id
- provider_subject
- scopes
- created_at
- revoked_at

## Data rules
- Every personal row must have a user_id.
- Enable RLS on all user-owned tables.
- Use private object storage for uploaded work.
- Validate ownership on every server-side operation.
- Never trust a user_id sent from the browser; derive it from the authenticated session.
- Keep service-role credentials server-only.
- Support export and account deletion.

---

# 8. ChatGPT integration

## Goal

Allow ChatGPT to work with the learner's own Smart Error Notebook data after explicit authorization.

## Recommended approach

Build an authenticated MCP server as a separate backend service. Do not place MCP credentials in the browser.

## Initial MCP tools

### Read-only tools
- `search_errors(query, subject, topic, status)`
- `get_error(error_id)`
- `get_due_reviews(date)`
- `get_topic_weaknesses(subject)`
- `get_method(method_id)`
- `list_recent_errors(limit)`

### Write tools (separate permission)
- `save_review_result(error_id, rating, feedback)`
- `add_error_note(error_id, note)`
- `create_practice_request(error_id, difficulty, count)`

Do not allow ChatGPT to delete records by default.

## Permission design
- User initiates the connection.
- Request only the minimum scopes.
- Clearly explain read vs write permissions.
- Allow revocation.
- Use OAuth where supported, or short-lived scoped credentials for a controlled prototype.
- Log connector actions.
- Never share another user's records.
- Do not assume ChatGPT can automatically see the website merely because the user is signed in to both products.

---

# 9. Notifications and review reminders

## In-app
- Due today count.
- Upcoming review list.
- Overdue state.
- Review completion feedback.

## Browser notifications
- Ask permission only after explaining the benefit.
- Let the user choose notification time.
- Provide a fallback in-app reminder if permission is denied.
- Do not promise notifications when the browser is closed unless the push service and subscription are configured correctly.

## Reminder rules
- Use the user's timezone.
- Avoid duplicate reminders.
- Allow snooze.
- Let the learner pause reminders.
- Reschedule after a review result is recorded.

---

# 10. Search and knowledge organization

Search should cover:
- title;
- question text;
- OCR text;
- subject/topic;
- error category;
- root cause;
- formulas and keywords;
- saved methods.

Later enhancement:
- semantic search over the learner's own records;
- “find mistakes similar to this one”;
- identify recurring misconceptions across different chapters.

Search results must remain scoped to the authenticated user.

---

# 11. Security, privacy, and reliability

- Use HTTPS in production.
- Use secure, httpOnly cookies for sessions where appropriate.
- Keep secrets in server environment variables.
- Use database RLS.
- Use private storage buckets and signed URLs.
- Limit file size and accepted MIME types.
- Validate uploads server-side.
- Rate-limit AI and upload endpoints.
- Protect against prompt injection in uploaded content; treat document text as untrusted data, not system instructions.
- Keep an audit trail for connector access and important writes.
- Provide user export and deletion.
- Back up database and uploaded files.
- Avoid collecting unnecessary personal information.

---

# 12. Accessibility and responsive behavior

- Desktop-first for Windows development.
- Tablet and mobile layouts must support reading, reviewing, and image upload.
- Minimum comfortable touch target around 44px.
- Keyboard focus must be visible.
- Inputs need labels and validation messages.
- Status must not rely on color alone.
- Math content must be zoomable/readable.
- Support reduced motion.
- Avoid small low-contrast text.

---

# 13. Performance and cost strategy

## Cost principles
- Keep the application usable even when AI is not configured.
- Make AI analysis user-triggered, not automatic on every page load.
- Cache stable analysis results.
- Re-run only the requested analysis section where possible.
- Let the user choose explanation depth.
- Allow provider/model switching.
- Track approximate token/usage costs when provider data supports it.
- Set per-user rate limits and optional daily caps.
- Never claim a provider is free unless its current plan and limits have been verified.

## Initial architecture
- Next.js frontend and server routes.
- Supabase Auth/PostgreSQL/Storage for the first hosted prototype.
- Provider-neutral AI adapter on the server.
- MCP server as a separately deployable service.
- FSRS-compatible review scheduling.
- Background processing only when needed.

---

# 14. Development roadmap

## Phase 0 — Local setup
- Install Node.js LTS, Git, and VS Code.
- Run the starter project on Windows.
- Confirm the Forest dashboard renders.
- Add the Smart Error Notebook brand and navigation.

**Acceptance:** local app opens without runtime/build errors.

## Phase 1 — Core notebook
- Authentication.
- Create/edit/archive/delete mistake records.
- Subject/topic management.
- Search and filters.
- Persistent database.
- User-owned records and RLS.

**Acceptance:** a user can sign in, save a mistake, refresh, and still see it.

## Phase 2 — Images and capture
- Upload question and attempt images.
- Private storage.
- Image preview and replacement.
- OCR integration or manual transcription fallback.
- Multi-image record.

**Acceptance:** images remain linked to the correct user's record and are not publicly accessible.

## Phase 3 — AI tutor
- Provider-neutral AI adapter.
- Structured diagnosis schema.
- Deep explanation.
- Standard solution.
- Thinking path.
- Fast and alternative methods.
- Method comparison.
- Uncertainty and verification.

**Acceptance:** analysis is saved and can be reopened; unsupported/uncertain content is not presented as fact.

## Phase 4 — Practice and marking
- Similar exercise generator.
- Hidden answer keys.
- Image/text submissions.
- Step-by-step marking.
- Compare with original mistake.
- Repeated-error detection.

**Acceptance:** a learner can complete an exercise and receive a structured correction.

## Phase 5 — Review engine
- FSRS scheduling.
- Review queue.
- Review attempt capture.
- Review history.
- In-app reminders.
- Optional browser push notifications.

**Acceptance:** a recorded review updates the next due date correctly.

## Phase 6 — Thinking Lab and Method Library
- Pattern recognition.
- Thinking path visualizations.
- Fast method library.
- Cross-record links.
- Transfer practice.

**Acceptance:** methods can be saved and linked to multiple error records.

## Phase 7 — ChatGPT MCP connection
- Authenticated MCP service.
- Read-only tools first.
- Explicit user consent.
- Scoped write permissions later.
- Revocation and action logs.

**Acceptance:** ChatGPT can retrieve only the authorized user's permitted records.

## Phase 8 — Production deployment
- Push code to GitHub.
- Deploy frontend/backend.
- Configure production database and storage.
- Configure domain and HTTPS.
- Configure environment variables.
- Test auth, upload, AI, review, backup, and connector.
- Publish privacy and data-deletion guidance.

**Acceptance:** production site works across desktop and mobile, and user data remains private.

---

# 15. MVP acceptance checklist

The first usable release is complete only when:

- [ ] User can register and sign in.
- [ ] User can create, edit, archive, and delete a mistake.
- [ ] User can attach question and attempt images.
- [ ] User can browse and search their notebook.
- [ ] AI can identify the first incorrect step when evidence is sufficient.
- [ ] AI explains the underlying concept and root cause.
- [ ] AI presents a correct standard solution.
- [ ] AI compares valid efficient methods, or explains why no shortcut is appropriate.
- [ ] AI generates progressive exercises with separate answer keys.
- [ ] User can submit a new attempt and receive marking.
- [ ] Review dates are stored and updated.
- [ ] User can see recurring errors and topic weaknesses.
- [ ] ChatGPT connection is opt-in and scoped.
- [ ] User can export and delete their data.
- [ ] No secret API key is exposed to the browser.

---

# 16. Final product rules

1. **Notebook first:** the saved learning record is the center of the product.
2. **Simple interface:** few navigation items, clear labels, no clutter.
3. **Deep learning:** explanations must cover why, not just how.
4. **Thinking before shortcuts:** teach strategy selection before presenting speed techniques.
5. **Validity over cleverness:** never promote an invalid or fragile shortcut.
6. **Evidence-based mastery:** reading an explanation is not proof of learning.
7. **Learner control:** AI suggestions can be reviewed, edited, or dismissed.
8. **Privacy by default:** the notebook is private until the learner explicitly authorizes access.
9. **Cost awareness:** AI use is visible and controllable.
10. **Honest uncertainty:** ask for clarification instead of guessing.

**End of specification.**
