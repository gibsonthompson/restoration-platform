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

**Every kind of work, from the first version.** Water, fire and smoke, mold, storm and exterior, contents, demolition and rebuild. Most real jobs are several of these at once: a kitchen fire is also a water loss, a contents job and a rebuild. So the walkthrough is not set to one loss type. It listens for all of them and sorts the work afterward. Section 5 lists what each one captures.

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
- Consent line: "Everyone being recorded knows and agrees." Stored with who confirmed it and when. See section 8.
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

## 4. What gets captured on any job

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
| Equipment or work | "Three air movers and a dehu in here" | Recommended work, sorted by work type |
| Unaffected area | "Dining room is dry" | Room note; room listed as inspected |

**Claim fields are only ever suggested, one tap each.** Type of loss, date of loss, cause, sudden or gradual, category and class decide coverage, so they are never written automatically. Same rule as the document scanner.

Homeowner small talk is ignored. It stays in the transcript and never becomes a finding.

## 5. Scope types

One walkthrough can produce any combination of these. Every finding and scope line carries a **work type**, so "pull the wet cabinets, then replace them" becomes one demolition line and one rebuild line.

| Work type | Listens for | Scope covers | Nudges if missing |
|---|---|---|---|
| **Emergency services** | Active leak, open roof, broken window, no power, unsafe floor | Shutoff, board-up, tarping, temporary power, shoring, securing the property | Photo before and after the temporary repair |
| **Water** | Source, category, class, materials, wicking height, readings | Extraction, removal, cleaning and antimicrobial, drying equipment, monitoring | Source photo, category, wet materials, a dry reference reading |
| **Fire and smoke** | Origin area, char, heat damage, residue type (dry, oily, protein, extinguisher), odor, how far smoke traveled, whether the HVAC ran | Debris removal, residue cleaning by surface, sealing, deodorizing, duct cleaning, electronics evaluation, water left by firefighting | HVAC, attic, closets and cabinets, rooms away from the fire |
| **Mold** | Visible growth, extent, moisture source, musty odor, occupants reporting symptoms (as *reported*) | Source correction, containment, negative air and filtration, removal, cleaning, independent clearance testing | Moisture source, extent, whether an assessor's protocol exists |
| **Storm and exterior** | Roof slope, siding, gutters, windows, hail or wind marks, fallen trees, water entry point | Temporary protection, roof, siding, gutters, windows, fencing, interior water | Each elevation, each roof slope, the entry point from inside and out |
| **Contents** | Items affected, condition, salvageable or not | Moving, pack-out, cleaning, storage, disposal, inventory | Item photo, quantity, make and model on high-value items |
| **Demolition** | Materials to remove, extent, layers | Removal by surface and material, haul-off, protecting what stays | Age of the home, asbestos or lead testing |
| **Rebuild** | Existing finishes: drywall texture, paint, trim profile, flooring type and direction, cabinets, counters, doors, fixtures | Replacement by trade, in room order, plus matching, permits, and detach and reset | Finish close-ups, continuous flooring into the next room, matching concerns |

**How types get chosen.** The job's type of loss sets the starting vocabulary and prompts. Others switch on when the tech describes them, and show as chips at the top of review that can be turned off.

**Sewage and other Category 3 losses** are handled under Water, with stricter removal and protection rules.

**Rules by type:**

- **Rebuild lines never appear from demolition alone.** The app proposes the pair ("Removing 2 ft of drywall: add replacement?") and a person confirms.
- **Mold:** describe "visible suspected growth". Never name a species, declare an area safe or give health advice. Some states license mold assessment and remediation separately, so check each state served.
- **Fire:** the tech records what they see. The app never states an origin or cause as fact.
- **Roof:** never prompt anyone to climb. Ground-level, ladder-edge and drone photos count.
- **Hazardous materials:** suspected asbestos or lead always produces a "test before demolition" item, never a removal line.

### App changes this requires

- `resto_claims.type_of_loss`: add **Storm**. Today it falls under Other, with no causes to pick from.
- **Claim Readiness** and the **Scope page** both demand a water category and drying class on every job, and the Scope page also requires a moisture map. Fire, mold and storm jobs can never pass. Requirements must depend on the work types present.
- **Outside areas**: roof slopes and elevations are recorded as rooms under an "Exterior" structure, which the app already suggests by name. They need no floor dimensions and should be left out of floor and wall totals.
- **Xactimate export** creates line items only from water mitigation sketches today. Other types appear in the scope and report first; export follows later.

## 6. The report

1. Job header, inspection date and time, inspector
2. Loss summary: cause as observed, cause as reported
3. Work types included
4. Areas inspected, including unaffected ones
5. Room by room: conditions, readings, photos, then recommended work **grouped by work type**
6. Equipment recommended
7. Hazards and testing needed before demolition
8. Pre-existing conditions
9. **Open items:** what still needs measuring, testing or photographing
10. Footer: "Preliminary. Based on visible conditions at the time of inspection. Not an estimate.", plus who reviewed it

The same walkthrough can print as **one combined report** or as **separate scopes**, such as mitigation now and rebuild later, since they are often approved at different times and may go to different people.

Every quantity prints its basis: **Measured** (from the sketch), **Stated** (said on site) or **To be measured**. A measured value always wins; if the two disagree, the review screen shows both. No prices.

### Rules enforced in code, not in the prompt
- Every scope line must reference at least one finding, photo or reading that exists. Otherwise it moves to Open items.
- Every number must match its source. Otherwise the quantity becomes "To be measured".
- Standards are named only where they apply (S500 water, S520 mold, S700 fire and smoke) but section numbers are never cited, since we do not hold the licensed text.
- A report cannot be created from an unapproved scope.
- The report never contains the transcript.

## 7. How it works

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
- **`resto_walkthrough_findings`**: room or proposed room name, kind, basis (`observed`, `reported`, `recommended`), work type, text, structured values, exact quote, segment, review status, resulting note ID
- **`resto_walkthrough_finding_media`**: links findings to photos

Changes to existing tables:

- `resto_media`: `walkthrough_id`, `capture_source` (`manual`, `voice`, `auto`), `review_status`. Also starts filling `photo_kind`, which exists and is unused. Every existing photo query must exclude unreviewed frames so they cannot reach a client pack or report.
- `resto_scopes`: `walkthrough_id`, `work_types`, `status` (`draft`, `approved`), `approved_by`, `approved_at`
- Deleting a room unassigns its segments and findings; it does not delete them. Deleting a claim deletes everything, including stored audio.

### Server

| Endpoint | Does |
|---|---|
| `POST /api/resto/walkthrough/segment` | Transcribes one uploaded clip, extracts findings, returns them. Safe to repeat. |
| `POST /api/resto/walkthrough/finish` | Full re-read in the background; the app watches the status, as with Photos & Notes |
| `POST /api/resto/walkthrough/report` | Builds the PDF and files it as `preliminary_report` |
| `POST /api/resto/scope` (extended) | Covers every work type instead of water and mold mitigation only. Also reads job notes, photo captions, measured quantities and findings; returns evidence IDs and basis per line |

The server bypasses row security, so each endpoint must confirm the caller belongs to the org **and** that the walkthrough, clip and storage path belong to that claim. Add a per-org daily limit on minutes.

**One scope engine, one rule set per work type.** Extend the existing scope generator rather than adding a second. Each work type is a small definition file: vocabulary, prompts, allowed tasks, units and checks. Adding a type later means adding a file. The Scope page and the walkthrough then show the same scope.

### Frontend

- `pages/WalkthroughList.tsx`, `features/walkthrough/WalkthroughLive.tsx`, `WalkthroughReview.tsx`
- `features/walkthrough/useCapture.ts` (camera, mic, frame buffer), `segmentQueue.ts` (save, upload, retry)
- `lib/db.ts` version 2: segment and frame tables. The current offline queue is a stub nothing uses, so this builds a real one for walkthroughs only.
- `components/BottomNav.tsx`, `App.tsx`: tab and routes
- `pages/ScopePage.tsx`: editing, approval, evidence on each line
- `pages/Documents.tsx`: Preliminary Report generator

## 8. Recording, consent and privacy

Not legal advice. **Have a lawyer confirm this before launch.**

- **Audio.** Many states let someone in a conversation record it. Roughly a dozen require everyone's consent, including California, Florida, Pennsylvania and Washington.
- **Picture.** Georgia treats images differently from sound: recording people's activities in a private place generally needs the consent of everyone observed. A home counts.
- **Approach: one rule everywhere.** Tell everyone, get a yes, record that yes. Pause is always one tap. Consider a sentence in the Work Authorization form.
- **Retention.** Audio is deleted 30 days after the walkthrough by default, adjustable per company. Transcripts, findings and photos stay with the job. A disputed claim may need the audio longer, so include a "keep" switch.
- Audio and photos go to the transcription and AI vendors. The privacy policy must say so.

## 9. Risks

| Risk | Handling |
|---|---|
| iPhone web app loses the camera or mic on lock, call or app switch | Save every clip immediately, detect the loss, show **Resume**. Keep the screen awake (works in installed apps from iOS 18.4). |
| Camera and mic behave differently installed vs. in Safari | Test both on real phones first (Phase 0). |
| Fans and dehumidifiers drown out speech | Test with real noise; recommend a headset; show "couldn't hear that" rather than guessing. |
| Misheard numbers | Show numbers prominently, keep the quote, always mark as *stated*. |
| Phone clears stored clips before upload | Upload continuously, show the unsent count, warn before closing. |
| Too many automatic photos | At most one per finding, skip near-duplicates, cap per room. |
| Heat and battery | Preview at 1080p, sample one or two frames a second, measure a 20-minute session. |

## 10. Cost per walkthrough

Estimate for 15 minutes with 40 photos, at current list prices:

| Item | Estimate |
|---|---|
| Transcription, about $0.006 per minute | $0.09 |
| Live extraction | about $0.01 |
| Final read, photo captions, scope | $0.25 to $0.40 |
| **Total** | **about $0.35 to $0.50** |

## 11. Build order

**Phase 0: prove it on a real iPhone.** A bare test page with camera, mic, clips and frame grabs, in Safari and installed. Try screen lock, an incoming call, airplane mode and 20 minutes of running.
*Continue if:* no saved clip is lost, and capture resumes after each interruption.

**Phase 1: walk and review.** Tab, live capture, room switching, notes feed, shutter and voice photos, review, write to job.
*Done when:* a three-room walkthrough fills in rooms, notes and photos with no typing, and clips recorded in airplane mode arrive later.

**Phase 2: scope and report, all work types.** Extended scope engine with all eight definitions, type-aware readiness, Storm as a loss type, evidence checks, editing and approval, Preliminary Report PDF.
*Done when:* water, fire, mold, storm and rebuild test walkthroughs each produce a usable scope; one mixed job (kitchen fire with water, contents and rebuild) sorts correctly; every line opens its evidence, and a planted unsupported line or number is caught by the checks.

**Phase 3: automatic photos and prompts.** Automatic frames, missing-item prompts, suggested claim fields.
*Done when:* on five real jobs, techs keep most of the automatic photos.

**Later:** word-by-word captions, Spanish narration with an English report, reading meters from frames, feeding approved lines of every work type into the Xactimate export, starting a walkthrough before the job exists.

Quality check from Phase 1 onward: at least 15 recorded walkthroughs, with every work type covered at least twice, and hand-written correct answers, scored for missed findings, invented findings, wrong rooms and wrong numbers. **Invented findings and wrong numbers matter most.**

## 12. Defaults

- All work types from the first version
- Audio and photos are kept, not full video
- Audio is deleted after 30 days, with a "keep" switch
- Owner, manager and lead tech can approve a scope

## 13. Sources

Read as search results and summaries, not full pages, so confirm prices and legal points before relying on them.

- Encircle: [Video Summary help](https://encircleapp.zendesk.com/hc/en-us/articles/45166337477901-Creating-a-Video-Summary-Mobile-App), [AI](https://www.getencircle.com/solutions/ai/)
- CompanyCam: [AI notes](https://companycam.com/resources/blog/companycam-ai-notes-turn-job-inspections-into-instant-reports)
- Others: [Scope it](https://www.scopeitapp.com/), [Feldy](https://feldy.ai/who-we-serve/restoration-contractors), [Estimatics](https://www.aiestimatics.com/resources/restoration-contractors)
- Verisk: [AI photo descriptions](https://xactware.helpdocs.io/l/enUS/article/gwbcenbbns-use-xact-ai-to-create-photo-descriptions-in-desktop)
- iPhone web apps: [speech recognition, 2021](https://firt.dev/ios-14.5/), [speech recognition, recent](https://bugs.webkit.org/show_bug.cgi?id=321436), [camera](https://bugs.webkit.org/show_bug.cgi?id=185448), [wake lock](https://bugs.webkit.org/show_bug.cgi?id=254545)
- Transcription prices: [OpenAI](https://models.litellm.ai/models/gpt-4o-transcribe), [Deepgram](https://www.cekura.ai/blogs/deepgram-pricing)
- Recording law: [50-state survey](https://justia.com/50-state-surveys/recording-phone-calls-and-conversations), [Georgia 16-11-62](https://law.justia.com/codes/georgia/title-16/chapter-11/article-3/part-1/section-16-11-62), [Georgia guide](https://www.rcfp.org/reporters-recording-guide/georgia/)
- Inspection practice: [R&R Magazine](https://randrmagonline.com/articles/91507-how-to-perform-initial-water-damage-inspection)
- Fire: [R&R Magazine](https://www.randrmagonline.com/articles/90979-how-to-oversee-a-fire-restoration-project), [Bloomington, MN](https://www.bloomingtonmn.gov/node/18347)
- Mold: [ANSI on S520-2024](https://blog.ansi.org/ansi/ansi-iicrc-s520-2024-professional-mold-remediation/), [Connecticut guidelines](https://portal.ct.gov/-/media/DPH/IEQ/Mold-Abatement-Guidelines---January-2024-Final.pdf)
- Rebuild: [United Policyholders on scope of loss](https://uphelp.org/claim-guidance-publications/the-scoop-on-scope-of-loss/), [matching rules by state](https://www.mwl-law.com/wp-content/uploads/2019/02/MATCHING-REGS-INVOLVING-PROP-DAMAGE-CLAIMS-CHART.pdf)
- Storm: [IBHS roof survey guide](https://ibhs.org/guidance/ricowi-roof-guide-survey-practices/), [Owens Corning checklist](https://owenscorning.com/roofing/tools/roof-storm-damage-checklist)
