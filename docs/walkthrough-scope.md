# Walkthrough: feature scope

Status: proposed, nothing built. December 2026.

## 1. Framing

**What it is.** The tech walks the loss with the phone up and talks. ScopeBook writes structured notes room by room as they speak, grabs photos of the damage, and turns the result into a reviewed preliminary scope report.

**What it is not.**

| Tempting framing | Why it is wrong here |
|---|---|
| A voice recorder with a summary | Encircle's Video Summary already does this from the audio alone. A paragraph of prose does not support a line item. |
| A separate walkthrough record | The job already has rooms, photos, notes and scopes. A second silo means entering the same facts twice, and two documents that can disagree. |
| An AI that looks at the house and writes the estimate | It would invent quantities. We measure and document; Xactimate prices. |

**The framing to build on:** a walkthrough is a *hands-free way to fill in the job*. Everything accepted from it lands in the existing rooms, notes and photos. The report is assembled from that evidence, and every line links back to what was said or photographed.

**The report has a name already.** The app defines a `preliminary_report` document type that nothing generates. That is the 24-hour initial inspection report described in section 9.1 of the project doc: cause of loss, pre-existing damage, photos, initial scope. The walkthrough is how it gets made.

**Three kinds of statement, never blended:**

1. **Observed**: the tech said it, or a photo or meter shows it.
2. **Reported**: someone else said it ("homeowner says the supply line burst Tuesday").
3. **Recommended**: work proposed because of 1 and 2.

## 2. What the market does

Vendor claims, taken from search results rather than hands-on testing.

| Product | Walkthrough behavior | Opening for us |
|---|---|---|
| Encircle Video Summary | Narrated room video, up to 5 minutes, summarized after it syncs. Audio only; it does not interpret the picture. | Live notes, whole-house session, photos tied to findings |
| Encircle Scope | Drafts an IICRC-aligned mitigation scope from field data | Show the evidence behind each line |
| CompanyCam Walkthrough Note | Talk and take photos, get an editable page and PDF. Not restoration-specific. | Rooms, materials, category and class, moisture, quantities |
| Scope it, Feldy, Estimatics | Spoken walkthrough to structured scope | Already connected to our sketches, drying data and forms |

Talk-and-snap is becoming standard. The difference worth building is **traceability**: tap any scope line and see the words, the time and the photo behind it.

Verisk's own AI photo descriptions must be approved by a person before a project can be completed. We follow the same rule.

## 3. The experience

### Entry
A **Walk** tab in the in-job navigation, in the center, styled like the existing "New" button: Overview, Events, **Walk**, Report, Share. It lists past walkthroughs and has one large Start button.

### Before starting
- Pick the structure (preselected if there is only one).
- Consent line: "Everyone being recorded knows and agrees." Stored with who confirmed it and when. See section 7.
- Camera and microphone permission, with a plain fix if either is blocked.

### During
Full screen, usable with one hand:

- **Top:** current room, elapsed time, connection and upload state.
- **Middle:** live camera.
- **Notes feed:** each finding appears as a short card a few seconds after it is said. Tap to edit, swipe to remove.
- **Bottom:** large shutter, Pause, Change room, Finish.

**Rooms.** "Now we're in the kitchen" switches to the Kitchen. If it does not exist, a one-tap **Add Kitchen** chip appears. Findings wait in "Unassigned" rather than being guessed into a room.

**Photos.** Three ways, all from the live camera:

1. Tap the shutter.
2. Say "take a photo" or "get a picture of this".
3. **Automatic:** when the tech describes damage, save the sharpest frame from around the moment they said it. The app keeps the last 15 seconds or so of frames in memory to make this possible, because the note arrives after the words. These are marked *Auto* and must be kept or dropped at review.

**Corrections.** "Scratch that, it's four feet" updates the earlier finding.

**Prompts.** Before leaving a room, one quiet line shows what is missing: "Kitchen: no wide shot, no ceiling height." It never blocks and never speaks.

### After
1. **Review**, room by room: findings with their photos; keep, edit, move or drop. Uncertain items come first.
2. **Accept** writes them to the job.
3. **Generate scope**, edit it, approve it.
4. **Create Preliminary Report** (PDF), listed under Report with the other documents.

## 4. What gets captured

| Finding | Example | Goes to |
|---|---|---|
| Damage | "Baseboard's swollen on the north wall" | Room note |
| Material | "Engineered hardwood over plywood" | Room note; suggests flooring type |
| Measurement | "About four feet of wicking" | Room note, marked *stated, not measured* |
| Moisture or air reading | "Drywall's reading 38" | Room note; offers the meter photo reader |
| Cause and origin | "Supply line under the sink let go" | Suggests claim cause fields |
| Reported statement | "Homeowner noticed it Tuesday" | Job note, labeled *reported by* |
| Pre-existing condition | "That stain is old" | Room note; photo flagged pre-existing |
| Hazard or access issue | "Popcorn ceiling, test before demo" | Job note; hazards section |
| Equipment or work | "Three air movers and a dehu in here" | Recommended work |
| Unaffected area | "Dining room is dry" | Room note; room listed as inspected |

**Claim fields are only ever suggested, one tap each.** Date of loss, cause, sudden or gradual, category and class decide coverage, so they are never written automatically. Same rule as the document scanner.

Homeowner small talk is ignored. It stays in the transcript and never becomes a finding.

## 5. The report

1. Job header, inspection date and time, inspector
2. Loss summary: cause as observed, cause as reported
3. Areas inspected, including unaffected ones
4. Room by room: conditions, readings, photos, recommended work
5. Equipment recommended
6. Hazards and testing needed before demolition
7. Pre-existing conditions
8. **Open items:** what still needs measuring, testing or photographing
9. Footer: "Preliminary. Based on visible conditions at the time of inspection. Not an estimate.", plus who reviewed it

Every quantity prints its basis: **Measured** (from the sketch), **Stated** (said on site) or **To be measured**. A measured value always wins; if the two disagree, the review screen shows both. No prices.

### Rules enforced in code, not in the prompt
- Every scope line must reference at least one finding, photo or reading that exists. Otherwise it moves to Open items.
- Every number must match its source. Otherwise the quantity becomes "To be measured".
- Standards are named (S500, S520, S700) but section numbers are never cited, since we do not hold the licensed text.
- A report cannot be created from an unapproved scope.
- The report never contains the transcript.

## 6. How it works

```
camera ──> frame buffer in memory ──> chosen frames ─┐
mic ────> short audio clips ─────────────────────────┤
                                                     v
                                       saved on phone first (Dexie)
                                                     v
                                       private storage, org folder
                                                     v
                            server: transcribe ──> extract findings ──> live feed
                                                     v
              Finish: re-read the full transcript ──> review ──> scope ──> PDF
```

### Decisions

**Short clips, not a live audio stream.** Audio is cut at natural pauses, 15 seconds at most, saved to the phone, uploaded, then transcribed. Notes should appear within about 5 to 10 seconds. One path covers good signal, weak signal and basements: the clips simply catch up later. A streaming connection would show words sooner but needs a second path for dropouts. Word-by-word captions can be added later without changing anything else.

**Do not use the browser's built-in speech recognition.** It has been reported broken in installed iPhone web apps since 2021, and again on iOS 26 and 27.

**Transcription: OpenAI's transcription API to start.** The backend already has an OpenAI integration, so there may be no new vendor. Deepgram is the alternative, priced similarly and strong on custom vocabulary. Decide by running the same 10 real jobsite clips through both, scored on trade terms and numbers. Keep it behind one function so it can be swapped.

**Frames, not video.** Fifteen minutes of 1080p video is roughly 500 MB. The audio plus 40 frames is under 30 MB. Frames are about 2 megapixels, compared with 12 from the phone's camera: fine for context, weak for fine detail. So the walkthrough also offers **High-res photo**, which pauses it and opens the normal camera.

**Models.** The small model for live extraction, the mid model for the final read, photo captions and scope, through the backend's existing model settings.

**Two reads.** The live read is a preview. On Finish, the whole transcript is read again so late corrections and out-of-order clips resolve. Anything the tech edited is kept exactly as they left it.

### Data

New tables, all with `org_id` and the same access policies as the rest of the app, including shared estimators:

- **`resto_walkthroughs`**: claim, structure, status (`recording`, `paused`, `processing`, `review`, `applied`, `discarded`, `failed`), start and end, consent record, audio delete date
- **`resto_walkthrough_segments`**: sequence, room, time range, audio path, transcript, status, error. The ID is created on the phone so a retry never duplicates.
- **`resto_walkthrough_findings`**: room or proposed room name, kind, basis (`observed`, `reported`, `recommended`), text, structured values, exact quote, segment, review status, resulting note ID
- **`resto_walkthrough_finding_media`**: links findings to photos

Changes to existing tables:

- `resto_media`: `walkthrough_id`, `capture_source` (`manual`, `voice`, `auto`), `review_status`. Also starts filling `photo_kind`, which exists and is unused. Every existing photo query must exclude unreviewed frames so they cannot reach a client pack or report.
- `resto_scopes`: `walkthrough_id`, `status` (`draft`, `approved`), `approved_by`, `approved_at`
- Deleting a room unassigns its segments and findings; it does not delete them. Deleting a claim deletes everything, including stored audio.

### Server

| Endpoint | Does |
|---|---|
| `POST /api/resto/walkthrough/segment` | Transcribes one uploaded clip, extracts findings, returns them. Safe to repeat. |
| `POST /api/resto/walkthrough/finish` | Full re-read in the background; the app watches the status, as with Photos & Notes |
| `POST /api/resto/walkthrough/report` | Builds the PDF and files it as `preliminary_report` |
| `POST /api/resto/scope` (extended) | Also reads job notes, photo captions, measured quantities and findings; returns evidence IDs and basis per line |

The server bypasses row security, so each endpoint must confirm the caller belongs to the org **and** that the walkthrough, clip and storage path belong to that claim. Add a per-org daily limit on minutes.

**One scope engine.** Extend the existing scope generator rather than adding a second. The Scope page and the walkthrough then show the same scope.

### Frontend

- `pages/WalkthroughList.tsx`, `features/walkthrough/WalkthroughLive.tsx`, `WalkthroughReview.tsx`
- `features/walkthrough/useCapture.ts` (camera, mic, frame buffer), `segmentQueue.ts` (save, upload, retry)
- `lib/db.ts` version 2: segment and frame tables. The current offline queue is a stub nothing uses, so this builds a real one for walkthroughs only.
- `components/BottomNav.tsx`, `App.tsx`: tab and routes
- `pages/ScopePage.tsx`: editing, approval, evidence on each line
- `pages/Documents.tsx`: Preliminary Report generator

## 7. Recording, consent and privacy

Not legal advice. **Have a lawyer confirm this before launch.**

- **Audio.** Many states let someone in a conversation record it. Roughly a dozen require everyone's consent, including California, Florida, Pennsylvania and Washington.
- **Picture.** Georgia treats images differently from sound: recording people's activities in a private place generally needs the consent of everyone observed. A home counts.
- **Approach: one rule everywhere.** Tell everyone, get a yes, record that yes. Pause is always one tap. Consider a sentence in the Work Authorization form.
- **Retention.** Audio is deleted 30 days after the walkthrough by default, adjustable per company. Transcripts, findings and photos stay with the job. A disputed claim may need the audio longer, so include a "keep" switch.
- Audio and photos go to the transcription and AI vendors. The privacy policy must say so.

## 8. Risks

| Risk | Handling |
|---|---|
| iPhone web app loses the camera or mic on lock, call or app switch | Save every clip immediately, detect the loss, show **Resume**. Keep the screen awake (works in installed apps from iOS 18.4). |
| Camera and mic behave differently installed vs. in Safari | Test both on real phones first (Phase 0). |
| Fans and dehumidifiers drown out speech | Test with real noise; recommend a headset; show "couldn't hear that" rather than guessing. |
| Misheard numbers | Show numbers prominently, keep the quote, always mark as *stated*. |
| Phone clears stored clips before upload | Upload continuously, show the unsent count, warn before closing. |
| Too many automatic photos | At most one per finding, skip near-duplicates, cap per room. |
| Heat and battery | Preview at 1080p, sample one or two frames a second, measure a 20-minute session. |

## 9. Cost per walkthrough

Estimate for 15 minutes with 40 photos, at current list prices:

| Item | Estimate |
|---|---|
| Transcription, about $0.006 per minute | $0.09 |
| Live extraction | about $0.01 |
| Final read, photo captions, scope | $0.25 to $0.40 |
| **Total** | **about $0.35 to $0.50** |

## 10. Build order

**Phase 0: prove it on a real iPhone.** A bare test page with camera, mic, clips and frame grabs, in Safari and installed. Try screen lock, an incoming call, airplane mode and 20 minutes of running.
*Continue if:* no saved clip is lost, and capture resumes after each interruption.

**Phase 1: walk and review.** Tab, live capture, room switching, notes feed, shutter and voice photos, review, write to job.
*Done when:* a three-room walkthrough fills in rooms, notes and photos with no typing, and clips recorded in airplane mode arrive later.

**Phase 2: scope and report.** Extended scope engine, evidence checks, editing and approval, Preliminary Report PDF.
*Done when:* every line opens its evidence, and a planted unsupported line or number is caught by the checks.

**Phase 3: automatic photos and prompts.** Automatic frames, missing-item prompts, suggested claim fields.
*Done when:* on five real jobs, techs keep most of the automatic photos.

**Later:** word-by-word captions, Spanish narration with an English report, reading meters from frames, feeding approved lines into the Xactimate export, starting a walkthrough before the job exists.

Quality check from Phase 1 onward: 10 recorded walkthroughs with hand-written correct answers, scored for missed findings, invented findings, wrong rooms and wrong numbers. **Invented findings and wrong numbers matter most.**

## 11. Decisions needed

| # | Question | Recommendation |
|---|---|---|
| 1 | Keep full video? | No. Audio and photos only. |
| 2 | How long to keep audio? | 30 days, with a "keep" switch |
| 3 | Which losses first? | Water, then mold and fire |
| 4 | Mitigation only, or rebuild too? | Mitigation first |
| 5 | Who can approve a scope? | Owner, manager and lead tech |

## 12. Sources

Read as search results and summaries, not full pages, so confirm prices and legal points before relying on them.

- Encircle: [Video Summary help](https://encircleapp.zendesk.com/hc/en-us/articles/45166337477901-Creating-a-Video-Summary-Mobile-App), [AI](https://www.getencircle.com/solutions/ai/)
- CompanyCam: [AI notes](https://companycam.com/resources/blog/companycam-ai-notes-turn-job-inspections-into-instant-reports)
- Others: [Scope it](https://www.scopeitapp.com/), [Feldy](https://feldy.ai/who-we-serve/restoration-contractors), [Estimatics](https://www.aiestimatics.com/resources/restoration-contractors)
- Verisk: [AI photo descriptions](https://xactware.helpdocs.io/l/enUS/article/gwbcenbbns-use-xact-ai-to-create-photo-descriptions-in-desktop)
- iPhone web apps: [speech recognition, 2021](https://firt.dev/ios-14.5/), [speech recognition, recent](https://bugs.webkit.org/show_bug.cgi?id=321436), [camera](https://bugs.webkit.org/show_bug.cgi?id=185448), [wake lock](https://bugs.webkit.org/show_bug.cgi?id=254545)
- Transcription prices: [OpenAI](https://models.litellm.ai/models/gpt-4o-transcribe), [Deepgram](https://www.cekura.ai/blogs/deepgram-pricing)
- Recording law: [50-state survey](https://justia.com/50-state-surveys/recording-phone-calls-and-conversations), [Georgia 16-11-62](https://law.justia.com/codes/georgia/title-16/chapter-11/article-3/part-1/section-16-11-62), [Georgia guide](https://www.rcfp.org/reporters-recording-guide/georgia/)
- Inspection practice: [R&R Magazine](https://randrmagonline.com/articles/91507-how-to-perform-initial-water-damage-inspection)
