# Courses

Creators write a course of lessons, quizzes and assignments and sell it, or
give it away, from their page. This file is for whoever builds a part of it:
the rules, the tables in short, and every function to call. Nobody writes SQL
for a course's tables anywhere but in `src/lib/courses/`.

What is here today: the tables, the rules, the stores,
[files in lessons](#files) (uploads, video, captions, the malware check and
the limits), the creator's screens, from the first lesson to Publish
([The builder](#the-builder)), and the player ([The player](#the-player)). No
page for learners and no sale yet, and `COURSES` is off ([The switch](#the-switch)).

## The parts

- **Buildbase** sells: price, places, codes, refunds, and who was granted
  what (item type `course`, an `access` benefit on `levuche_course`).
- **The app's database** (`DB`): what a creator writes and sells.
- **The learners' database** (`LEARNING_DB`, `migrations-learning/`): who may
  come in and what they have done. Databases of their own, so no statement
  and no batch names tables of both ([DATABASE.md](DATABASE.md)). Ids point
  from one to the other without keys.
- **The rules** (`access.ts`, `progress.ts`, `opens.ts`, `clocks.ts`,
  `publish-rules.ts`) are plain functions with no database and no fetch. The
  app, the sites Worker and the player ask the same ones.

## Rules

1. **One reason to come in is enough.** A row of `course_access` counts once
   it has started, until it ends, unless it was taken back or a hold on it is
   open. A refund ends that reason. What was learned stays.
2. **What this code can't read is shut**: a kind, a state, a rule, a field in
   a lesson's rules, a lesson whose section is missing, a price for people it
   can't tell. The app may be older than the row, after going back a release.
   The one exception shows less, never more: facts and extras it can't read
   are left out.
3. **A section's rules hold for all in it**, beside each lesson's own, and all
   of them must hold. So does "must be done" and "free to see".
4. **A message from Buildbase is a hint.** Read the grant again, then call
   `writeGrant` with when that read _began_: an older read never undoes a
   newer one. When Buildbase doesn't answer, people who are in stay in, and
   somebody new is told "try again", never "you haven't bought this".
5. **An email counts once it's proved.** Anyone can type another person's at
   a checkout, so a purchase gets a learner of its own, known by its order
   (`forOrder`), until that person signs in or opens a link in that inbox
   (`prove`). Then the two become one. Never look up a typed email.
6. **What a tier opens is in `course_offers.opens_json` only**, read live. The
   copy in `course_access` is proof of the sale. A lesson that leaves a tier
   stays with those who bought before when the creator says `keep`.
7. **A publish is whole or not at all.** It takes the draft that was read
   (`draft_rev`), the release and the tiers as they were then. Of two presses
   one wins and the other is told `changed`. Versions and releases never
   change (triggers).
8. **Counts are worked out again from the rows**, never plus one. The day
   somebody finished stays when lessons are added.
9. **A shut lesson's text, files and video address never leave the server.**
   `standingOf` gives `inside: null` when the course is shut; ask
   `inside.itemOpen(id)` before `reader.version` or `reader.mediaOf`, and send
   a body through `withoutAnswers`.
10. **What a named person watched goes to nobody else**: no outside script,
    pixel or referrer on a learner's page.
11. **A price's group is of the same course as its tier** (two keys).
12. **No name, email, address or network address of a learner** is in either
    database. An email is a keyed hash. The one name, on a certificate, is
    typed by the learner, sealed, and erased when they ask.
13. **An email's row is written before it's sent** (`queueSend`, then
    `claimSend`): never twice.

A later seller of a page never sees the last one's courses, files or
students. Those courses close to new buyers, and people who have one keep it
(`setSeller`).

## Who may open what

```ts
const live = await courseReader(env.DB).live(courseId); // null: no such course
const store = learningStore(learningDb(env), {
  sellerId: live.course.sellerId,
});
const standing = await standingOf(store, live, learnerId, now);
if (!standing.open.open) return shutPage(standing.open); // why, and since when
await store.enter(standing.enrolment.id, live.course.timezone); // their clocks
standing.inside.itemOpen(itemId); // open, or all it waits for and when
```

Wrap what asks the learners' database in `orTryAgain`: without the binding,
or when the database doesn't answer, it says `try-again`.

A course that can't be opened says why: `not-published`, `ended`,
`taken-down`, `gone`; or of the best of somebody's ways in: `held`,
`not-started`, `ended`, `revoked`, `unknown`; or `none`. A lesson says
`not-here`, `not-in-tier`, or `waits` with everything it waits for: `later`,
`no-clock`, `after-item`, `pass-item`, `by-hand`, `after-finish`, `unknown`.

After anything is done (`setDone`, a grade, a film watched far enough), call
`recount`. It's also the answer to a new release: the count says which release
it's from.

A course's `finish` rules may name lessons. Somebody whose tier hasn't one of
those never finishes, on purpose: the rule is the creator's. "All that must be
done" counts only what their tier has.

## Tables

The app's database (`migrations/0116_courses.sql`), all of a site and a
seller:

| Table                  | One row per                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| `courses`              | course: its details, what buyers are told, finish rules, state, the draft's number                     |
| `course_items`         | section, lesson, quiz or assignment of the draft, in one tree of three levels at most                  |
| `course_item_versions` | lesson as it was published; frozen                                                                     |
| `course_releases`      | press of Publish: the whole outline and the facts; frozen                                              |
| `course_runs`          | group; each course has one open one, dated groups come later                                           |
| `course_offers`        | tier: what it opens, how long, extras, refund rules. No amount                                         |
| `course_prices`        | way to pay for a tier: one Buildbase variant. No amount                                                |
| `course_certificates`  | kind of certificate: what it needs and how it looks                                                    |
| `course_media`         | video, sound, PDF, file or picture inside a lesson; private, apart from `files`                        |
| `course_media_tracks`  | captions, chapters or transcript of one                                                                |
| `course_media_uses`    | place that shows a file: a draft, a published version, a trailer, a logo, a reply. Unused files can go |

`0117_course_selling.sql` adds `sale_confirmations.course`, what a course's
Put on sale card showed beside its price (no code writes it yet), and makes
`ops_flags` and `selling_switches` again so a new switch needs no migration.

`0118_course_files.sql` adds `course_media.unused_since` and `course_limits`, a
page's own limits where the team gave it others.

The learners' database (`migrations-learning/`):

| Table                | One row per                                                                        |
| -------------------- | ---------------------------------------------------------------------------------- |
| `learners`           | person at one seller. Not the buyer, and not an email                              |
| `learner_identities` | way to recognise one: an order, an account, a hashed email with when it was proved |
| `enrolments`         | pass of one person through one course; starting again is a new one                 |
| `course_access`      | reason to come in, with the terms as bought                                        |
| `access_holds`       | reason to be shut out for now; several at once, each ends alone                    |
| `course_exceptions`  | rule for one learner: open early, more tries, needn't do it                        |
| `item_progress`      | lesson somebody opened: ticks, done, passed, best score                            |
| `play_progress`      | film for one learner: one bit for each 5 seconds watched                           |
| `learning_events`    | fact that matters, for the team and for a dispute; only added to                   |
| `attempts`           | try at a quiz or an assignment                                                     |
| `attempt_answers`    | answer in one                                                                      |
| `certificates`       | certificate given; only its name and its end can change                            |
| `course_sends`       | email about a course, due or sent                                                  |
| `play_sessions`      | player that is playing now: two at most                                            |
| `video_use_months`   | page and month: seconds stored and played, for limits and the cost alarm           |
| `video_use_warnings` | warning about video use that was sent                                              |

## State words

- A course: `draft`, `published`, `closed_to_new` (nobody new; those in stay),
  `ending` (open through `ends_on`), `ended`, `taken_down` (by the team).
- A tier or a price: `draft`, `on_sale`, `closed`. A tier that was on sale is
  never a draft again.
- A group: `draft`, `open`, `full`, `running`, `finished`, `cancelled`.
- A certificate's kind: `on`, `off`.
- A file: `waiting`, `uploading`, `processing`, `ready`, `failed`, `replaced`,
  `removed`; and looked at for malware: `waiting`, `clear`, `blocked`. Shown
  only when it's ready (or replaced) and clear: `mediaReady`.
- A hold: `late_payment` and `dispute`, which only Buildbase's answer starts
  and ends; `by_creator` and `by_team`, which only they end.
- Taken back: `refund`, `dispute_lost`, `unpaid`, or `other` for a word of
  Buildbase's we don't know. Pass `other`, never null: null lets them in.
- A try: `open`, `sent`, `needs_review`, `sent_back`, `graded`, `abandoned`.
- Every other list is in `words.ts`. A word with a higher number is known and
  refused until that release.

## Functions

Stores of the creator's side take `(db, { workspaceId })` and see that
workspace's page and its seller of now. They check no role: the caller did
([ROLES.md](ROLES.md)). A refusal is `{ ok: false, reason }`: `gone` (not
there, or not theirs), `changed` (read it again), `bad-value` with `problems`.

### `courseStore` (content-store.ts)

| Function       | What it does                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------- |
| `list`         | The page's courses, the newest first                                                                      |
| `counts`       | How many lessons each has, and whether its draft holds changes not live yet                               |
| `course`       | One course                                                                                                |
| `create`       | A new course as a draft, with its open group; `no-seller` before Start selling                            |
| `saveDetails`  | Saves some details; `seen` is what the screen showed of them                                              |
| `outline`      | The draft's sections and lessons, in reading order, without their text                                    |
| `item`         | One of them with its text                                                                                 |
| `addItem`      | Adds one, after another or at the end; takes the course's `draftRev`                                      |
| `addItems`     | Adds many at once, sections with all in them, all or none                                                 |
| `copyItem`     | A copy of one with all in it, right after it                                                              |
| `saveRules`    | Saves the rules of many at once, all or none                                                              |
| `saveItem`     | Saves a title, rules or text; takes the lesson's own `rev`, so two teachers can work at once              |
| `moveItem`     | Moves one, with all in it                                                                                 |
| `removeItem`   | Takes one out of the draft, with all in it; what was learned stays                                        |
| `removedItems` | What was taken out                                                                                        |
| `putBackItem`  | Puts one back with what went at the same moment                                                           |
| `checkPublish` | What stands in the way, lessons a tier would lose, what would change for learners, and hints              |
| `publish`      | Puts the draft live; `not-ready` with `stops`, `tier-loses` until `oldBuyers` is `keep` or `take`         |
| `releases`     | What was published and when                                                                               |
| `versions`     | One lesson's published versions, and which one learners see                                               |
| `oldVersion`   | One of them with its text, for the team                                                                   |
| `setState`     | Closes it to new buyers, opens it again, ends it now or on a day                                          |
| `remove`       | Takes a course away; refused while it's on sale or anyone may come in (`anyoneIn` of the learners' store) |

`takeDownCourse` is the team's: down, or back and closed to new buyers.

### `saleStore` (sale-store.ts)

| Function              | What it does                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `offers`, `offer`     | The tiers, closed ones too; one of them                                                      |
| `addOffer`            | A new tier, as a draft                                                                       |
| `saveOffer`           | Saves one for all who have it; takes its `termsRev`, and `oldBuyers` as a publish does       |
| `orderOffers`         | Puts them in an order                                                                        |
| `setOfferState`       | On sale (it must say how long access lasts and what is paid back), or closed with its prices |
| `prices`, `price`     | The prices, by tier; one of them                                                             |
| `addPrice`            | A new way to pay, as a draft                                                                 |
| `savePrice`           | Its name, another length of access, who may use it                                           |
| `linkPrice`           | Ties it to Buildbase's item and variant; `taken` when another price has that one             |
| `setPriceState`       | On sale once it's linked and its tier is; or off                                             |
| `runs`                | The groups                                                                                   |
| `savePlaces`          | How many may be in a group at once, whatever they paid                                       |
| `certificates`        | The kinds of certificate                                                                     |
| `certificate`         | One of them                                                                                  |
| `addCertificate`      | A new kind, off                                                                              |
| `saveCertificate`     | Saves one; those given out stay as they were, and their logo is kept                         |
| `setCertificateState` | Starts or stops giving it                                                                    |

`notSellable` says what a tier's terms still miss.

### `mediaStore` and `mediaJobs` (media-store.ts)

| Function          | What it does                                                                       |
| ----------------- | ---------------------------------------------------------------------------------- |
| `add`             | A row for a file on its way                                                        |
| `get`, `list`     | One file; the page's files, the newest first                                       |
| `some`            | Some files by id                                                                   |
| `startedSince`    | How many uploads were started since a moment                                       |
| `stored`          | Bytes and seconds kept or promised, for limits                                     |
| `rename`          | Another file name                                                                  |
| `uses`            | Where it's shown                                                                   |
| `remove`          | Marks it to be deleted; `in-use` while a draft or a published version shows it     |
| `useInAttempt`    | The files in a teacher's reply to a try                                            |
| `tracks`          | Its captions, chapters and transcripts                                             |
| `saveTrack`       | Keeps one, in place of the one in that language, and answers the old key to delete |
| `checkTrack`      | Somebody read the captions and says they're right                                  |
| `removeTrack`     | Takes one away, and answers its key                                                |
| `byId`            | (jobs) One file                                                                    |
| `byStoreKey`      | (jobs) The file of a video host's message                                          |
| `update`          | (jobs) What the host or the malware check said; `from`: only out of those states   |
| `noteUnused`      | (jobs) Notes since when nothing shows a file                                       |
| `removeUnused`    | (jobs) Marks files nothing has shown since a day                                   |
| `unsettled`       | (jobs) Files still on their way that were started a while ago                      |
| `unchecked`       | (jobs) Files nobody has looked at for malware yet                                  |
| `withoutCaptions` | (jobs) New videos with no captions yet                                             |
| `keepAutomatic`   | (jobs) Keeps the host's captions, never over a person's                            |
| `failedAtHost`    | (jobs) Videos we refused that the host still has                                   |
| `storedBeside`    | (jobs) Seconds a seller keeps beside one video                                     |
| `storedBySite`    | (jobs) Seconds of video each page keeps                                            |
| `toDelete`        | (jobs) Files whose bytes must go now, with their tracks' keys                      |
| `forget`          | (jobs) Their bytes are gone: the rows too                                          |
| `freeAttempts`    | (jobs) Replies to these tries are gone                                             |

`mediaReady` says whether a learner may be shown a file. `courseFileKey` and
`courseTrackKey` are their names in the private bucket, `courseUploadKey` where
a file waits until it was checked, `tracksOf` the tracks of several files.

### `courseReader` (course-reader.ts)

Only what was published, held to no workspace: settle who is asking first.

| Function  | What it does                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------ |
| `live`    | The course, its live release, every tier, its open group and its kinds of certificate, at one moment               |
| `release` | An older release                                                                                                   |
| `version` | A published lesson's text, by the version the release names                                                        |
| `mediaOf` | The files that version shows, with their captions                                                                  |
| `sold`    | What a purchase bought, by Buildbase's item and variant. Null results: not a course                                |
| `onSale`  | Tiers and prices to be bought now. Ask `coursesOpen` first, and don't show a `by_link_only` price without its link |

`courseNow` and `heldBy` turn those into what the rules ask for.

### `learningStore` (learning-store.ts), with `learnerStore` in it

Takes `(learningDb(env), { sellerId })` and sees that seller's people only.

Who somebody is:

| Function       | What it does                                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| `forOrder`     | The learner of a purchase, by its order alone                                                        |
| `forInvite`    | The learner a creator lets in by email; found by `prove` once that inbox was opened                  |
| `byOrderLink`  | Whom the link after paying opens; `sign-in` once they have proved who they are                       |
| `byProof`      | The learner with a proved email or account; makes nobody                                             |
| `prove`        | A sign-in, or a link opened in their inbox: every record that is them becomes one, and it's answered |
| `join`         | Joins two records whole; `prove` does it                                                             |
| `learner`      | One learner                                                                                          |
| `setPlace`     | Their language and time zone                                                                         |
| `setReminders` | No more lesson reminders, or again                                                                   |

Ways in:

| Function      | What it does                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| `writeGrant`  | Writes what Buildbase says of a grant, read again just now; makes the row and the pass the first time |
| `ways`        | Every way in to a course's group, closed ones too                                                     |
| `allWays`     | To any of the seller's courses                                                                        |
| `waysOfOrder` | Of one order                                                                                          |
| `access`      | One of them                                                                                           |
| `letIn`       | Lets somebody in by hand, to all or to a tier that was ever on sale                                   |
| `changeEnd`   | Another end, for access given by hand only                                                            |
| `shutOut`     | Shuts one way in for now, by the creator or the team                                                  |
| `letBackIn`   | Ends that                                                                                             |
| `moveAccess`  | A gift is claimed: the row moves                                                                      |
| `anyoneIn`    | Whether anyone may enter a course now                                                                 |
| `peopleIn`    | How many are in a group, each once, for its places                                                    |

A pass, and lessons:

| Function          | What it does                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| `currentPass`     | A learner's pass in a group                                                                        |
| `passes`          | Every pass of one learner                                                                          |
| `enrolment`       | One pass                                                                                           |
| `enter`           | They came in: the first time, their own clocks start and access that counts from then gets its end |
| `startAgain`      | A clean pass; the old one and its certificate stay                                                 |
| `writeCount`      | Keeps a count; `recount` calls it                                                                  |
| `progress`        | What they've done, by lesson                                                                       |
| `openItem`        | A lesson was opened; ask `itemOpen` first                                                          |
| `addActive`       | Real time spent in one                                                                             |
| `saveMark`        | Ticks and answers inside a lesson, one block's                                                     |
| `setDone`         | Done, passed, or both; the first day and the best score stay                                       |
| `clearDone`       | Takes back their own "Mark as done"                                                                |
| `exceptions`      | One learner's own rules                                                                            |
| `addException`    | Opens a lesson or a section early, gives more tries, or says a lesson needn't be done              |
| `removeException` | Takes one back                                                                                     |

Films, quizzes, certificates and the rest:

| Function           | What it does                                                                        |
| ------------------ | ----------------------------------------------------------------------------------- |
| `films`            | What was watched, and where to go on                                                |
| `saveFilm`         | Adds what was just watched; two devices lose nothing                                |
| `startPlaying`     | A film starts; the third at once stops the oldest                                   |
| `keepPlaying`      | Every few seconds; false means stop                                                 |
| `stopPlaying`      | It ended                                                                            |
| `playing`          | One player's place, ended ones too                                                  |
| `countedToNow`     | What an ended player watched is counted until now                                   |
| `filmStartedSince` | Whether a film was started in a pass since a moment                                 |
| `startAttempt`     | Starts a try, or answers the open one; `no-tries`                                   |
| `saveAnswer`       | Keeps one answer while the try is open                                              |
| `sendAttempt`      | Sends it with the marks our server gave                                             |
| `attempt`          | One try                                                                             |
| `attempts`         | Every try at a lesson                                                               |
| `answers`          | The answers of one, with their marks                                                |
| `waiting`          | Work a person must look at, the longest waiting first                               |
| `gradeAttempt`     | A person's marks and words                                                          |
| `sendBack`         | Back to do again                                                                    |
| `issueCertificate` | Gives one, once for a pass and a kind; `standing.inside.due` says which             |
| `certificatesOf`   | Every certificate of one learner                                                    |
| `nameCertificate`  | The sealed name on it, and whether its page shows it                                |
| `endCertificate`   | It counts no more                                                                   |
| `queueSend`        | Writes that an email is due; false when it was written before                       |
| `skipSends`        | Emails still to come aren't wanted any more                                         |
| `record`           | Keeps a fact, with no name in it                                                    |
| `events`           | What happened in a pass and to its ways in: the team's list, and proof in a dispute |
| `students`         | People in a course, the last seen first; or those who never came                    |

### `learningJobs` (learning-jobs.ts)

Over every seller, so never for a person's request.

| Function            | What it does                                                                          |
| ------------------- | ------------------------------------------------------------------------------------- |
| `sendsDue`          | Emails due now. Ask for access and money first, then the rest, 60 a minute in all     |
| `claimSend`         | Takes one before sending it; only the job told true sends                             |
| `settleSend`        | It went, or it won't go and why                                                       |
| `accessEnding`      | Access that ends between two moments                                                  |
| `toRecheck`         | Purchases Buildbase confirmed longest ago: read them again, then `writeGrant`         |
| `notCounted`        | Passes whose count is from another release: `recount` each                            |
| `sweepPlaying`      | Clears who was playing a day ago                                                      |
| `certificateByCode` | A certificate for its public page; show the name only when `namePublic`               |
| `addPlayed`         | Adds seconds a page's learners watched in a month                                     |
| `setStored`         | The most a page kept in a month                                                       |
| `videoUse`          | Both, for one page                                                                    |
| `videoUseOfAll`     | Both, for all of Levuche                                                              |
| `playedSince`       | Seconds a page's learners watched since a month                                       |
| `playedSinceBySite` | The same of every page                                                                |
| `claimWarning`      | One warning of a month, about a page or the team's bill; only the job told true sends |
| `giveBackWarning`   | It couldn't be sent: the next night may                                               |

### The rest

| Function                                             | File                 | What it does                                                                                |
| ---------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------- |
| `standingOf`                                         | `standing.ts`        | Where one learner stands: may they come in, what is open, done and due. Writes nothing      |
| `recount`                                            | `standing.ts`        | The same, and keeps the count; `finishedNow` is true once                                   |
| `shutForAll`                                         | `standing.ts`        | Whether the course itself is shut, for a page that knows nobody                             |
| `courseShut`, `wayShut`, `courseOpen`                | `access.ts`          | Why a course, a way in, or all of them don't count now                                      |
| `endOfAccess`                                        | `access.ts`          | When a length of access ends                                                                |
| `itemOpen`, `outlineOpen`, `waitsFor`                | `access.ts`          | One lesson, all of them, one rule                                                           |
| `mayPreview`                                         | `access.ts`          | A free lesson, for somebody we don't know                                                   |
| `nextOpening`                                        | `access.ts`          | The next lesson that opens by itself, for its one email                                     |
| `openedByHand`, `triesLeft`, `todayIn`               | `access.ts`          | What a creator opened, tries left, the course's own day                                     |
| `placesOf`, `stepsOf`                                | `opens.ts`           | An outline to ask, and what in it can be done                                               |
| `tierOpens`, `oldBuyerKeeps`, `holds`, `lostBy`      | `opens.ts`           | What a tier opens, what an old buyer keeps, both, and what a tier lost                      |
| `completionOf`, `doneBy`, `markedByLearner`          | `progress.ts`        | How a lesson is done, whether it is, whether they say so themselves                         |
| `isRequired`, `itemDone`, `itemPassed`               | `progress.ts`        | Must it be done, is it, was it passed                                                       |
| `countOf`, `certificateDue`                          | `progress.ts`        | How far they are, whether a kind of certificate is due                                      |
| `canComplete`, `canPass`, `needsPerson`              | `progress.ts`        | Whether that can ever happen, and whether a person must mark it                             |
| `publishProblems`, `offerProblems`                   | `publish-rules.ts`   | What stands in the way of a course, or of a tier                                            |
| `bitsOf`, `joinBits`, `secondsIn`, `percentWatched`  | `watched.ts`         | A film's watched parts                                                                      |
| `dayIn`, `momentOf`, `endOfDay`                      | `clocks.ts`          | Days and moments in a time zone                                                             |
| `daysAfter`, `lengthAfter`, `isZone`                 | `clocks.ts`          | So many days or months on, and whether a zone is one                                        |
| `courseKeys`, `emailKeys`                            | `keys.ts`            | The Worker's secrets, and an email's hash for one seller                                    |
| `sealName`, `openName`                               | `keys.ts`            | The name on a certificate                                                                   |
| `keyFor`                                             | `keys.ts`            | A key for one use, made from the Worker's secret; the stores and the player's passes use it |
| `newId`, `isId`, `slugFrom`                          | `ids.ts`             | Our ids, and a course's short name                                                          |
| `newCertificateCode`, `readCertificateCode`          | `ids.ts`             | A certificate's code, and one as people type it                                             |
| `learningDb`, `orTryAgain`                           | `learning-db.ts`     | The one door to the learners' database, and "try again"                                     |
| `eraseCourseOrders`, `eraseLearners`                 | `erase.ts`           | Forgets buyers by their orders, or learners                                                 |
| `eraseSellers`, `sitesWithPeople`                    | `erase.ts`           | For a page removed for good                                                                 |
| `check…` and `read…`                                 | `words.ts`           | Each JSON column as sent (all slips named), and as stored (never throws)                    |
| `withoutAnswers`, `shownFacts`                       | `words.ts`           | A body and facts as others may see them                                                     |
| `mediaIn`, `toStored`, `isWord`, `isDay`, `isMoment` | `words.ts`           | Files in a body, a JSON column's text, and small checks                                     |
| `releaseChanges`                                     | `release-changes.ts` | What a publish changes, lesson by lesson                                                    |
| `isRight`, `questionTrouble`                         | `marking.ts`         | Whether an answer is right (null: a person reads it), and why one never could be            |
| `plainAnswer`, `typedNumbers`                        | `marking.ts`         | A short answer and a number as people type them                                             |

## The builder

Where a creator writes a course: `/sites/<page>/selling/courses`
(`src/app/(app)/sites/[workspaceId]/selling/courses/`). A tab of the Store for
the owner and admins; editors and viewers have no Store menu, so they get a
place "Courses" in the page's own menu. Their words are `COURSE_WORDS`
(`src/lib/courses-copy.ts`), the guide is `docs/help/courses.md`.

- **Who may.** Everyone on the team may look. `edit` writes. `publish` deletes
  a course. `COURSE_ACTIONS` (`builder/actions.ts`) is the whole list, and
  each server action asks it again. Agents have no tool for it. With `COURSES`
  off nothing is drawn and no action answers.
- **Logic is plain.** `src/lib/courses/builder/` holds it with no React and no
  Next: `outline.ts` (moves), `import.ts` (files and pasted lists to titles),
  `schedule.ts` (the course by day), `finish.ts`, `details.ts`,
  `problems.ts` (which box a slip belongs to). Screens only draw.
- **Saving.** The outline sends one change at a time (`outline-queue.ts`):
  each shows at once and goes out in order with the draft's number. When a
  teammate was quicker, the fresh outline is read and what still fits is done
  again. Undo is a change like any other. Texts and details go through
  `autosave.ts`: one save at a time, three-way merge by box, and only a box
  both changed asks "Keep mine" or "Take theirs".
- **Unfinished answers** (a link with no address, a rule with no day) stay on
  the screen as "Not saved yet". The last whole answer stays kept.
- **One lesson** is `[courseId]/[itemId]` (`_lesson/`). `builder/lesson.ts`
  holds it as one field for each part and each question, so a part that isn't
  finished keeps only itself from being saved, and two people are asked only
  about a part both changed. An empty part isn't kept. A lesson with a word
  this app doesn't know can be looked at nowhere and changed nowhere
  (`lessonNow`): saving it would lose that word.
- **Its text** is @levuche/ui's rich text with `lesson` and `headings`:
  markdown when that says it all, else a rich document
  (`builder/lesson-doc.ts`, `_lesson/text-nodes.ts`). Draw it with
  `<RichText text={text} lesson headings />`.
- **A file** is chosen in its part and sent by the uploads of every course
  screen. An open lesson takes it in itself (`open`); otherwise `fillLesson`
  puts it into the part it was chosen for (`block`).
- **Notes** (`body.notes`) are the team's. A publish leaves them out of the
  version (`json_remove`), and `withoutAnswers` drops them too.
- **Questions** are marked by `isRight` alone, in the editor's "Try it
  yourself" and for learners. `questionTrouble` says why one can't be answered
  right; a question with no right answer keeps the course from going live, a
  self-check one too.
- **An assignment** says what may be sent in `body.task.answers` (words, a
  link; none said is both). Whether a person looks is its completion:
  `approved` or `sent`.
- **Publish** (`publish-form.tsx`) shows `checkPublish`: what changes, what
  stands in the way with a link to it, hints that stop nothing, and, when a
  tier would lose lessons, a choice with nothing picked. It sends the draft's
  number and the release that was read. When either is another by now nothing
  goes out, and the answer is the new list, with `published-first` when a
  teammate was quicker. Going there from a lesson waits for its last save
  (`builder/leaving.ts`).
- **Older versions** are read with `versions` and `oldVersion`. Putting one
  back is a save of the draft, beside the notes and rules of now: learners see
  it after the next publish, as a new version.
- **A video embed from YouTube** goes only in a free lesson; **a promise with
  no proof** keeps a course from being published (`publish-rules.ts`).
- **Subjects we can't sell yet** are `SUBJECTS_TO_CHECK` in `words.ts`. They
  may be written. The screens say so.
- **Uploads** come through `builder/media.ts`, the one door to the upload
  functions.

## Files

A lesson's video, sound, PDFs, pictures and other files are `course_media`,
apart from the page's public pictures. No file passes through the app: the
browser sends a video straight to its host, and everything else straight to
the private bucket, each to an address signed for that one file.

| Kind    | Kept                      | At most        | What it is, by its bytes                            |
| ------- | ------------------------- | -------------- | --------------------------------------------------- |
| video   | at the video's host (Mux) | 10 GB, 3 hours | what the host can read                              |
| audio   | private bucket            | 2 GB           | MP3, M4A, AAC, WAV, OGG, FLAC                       |
| pdf     | private bucket            | 500 MB         | PDF                                                 |
| file    | private bucket            | 500 MB         | any, but a program under another name               |
| picture | private bucket            | 20 MB          | JPEG, PNG, WebP; its place and camera are taken out |

The numbers are in `media-limits.ts` alone.

**Rules**

- **Nothing under `course-files/<id>` was never checked.** An upload waits
  under `course-files/incoming/<id>`. `checkFile` copies those very bytes on
  once they're clean, and only then is the file `clear`. A link is only ever
  made for the first key, by `fileLink`, which answers null for a file that
  isn't `mediaReady`. Ask `itemOpen` before it.
- A link works for 15 minutes (sound: 6 hours) and says itself what the file
  is and whether it's shown or saved. Never put the bucket on a public address.
- A video has no check: its host makes a new film of it. It's played with a
  token signed for one video (`VideoHost.watch`), five hours at most.
- **The video's host is asked, never believed.** A message, "it's sent" and
  the nightly look all end in `syncVideo`, which reads the video there again.
  So a message twice, late or in another order does no harm.
- Everything asks `VideoHost` (`video/host.ts`). Mux is `video/mux.ts`,
  chosen in `video/settings.ts`. Its terms allow no cache or proxy in front of
  a video: the player loads it from Mux itself. Development and production
  each need a Mux environment of their own.
- Captions are ours: the host writes them once (`automaticLanguage` says for
  which languages), we keep plain VTT of our own and draw from that. They
  never come back over a person's.
- Limits of a page: 10 hours of video kept, 50,000 minutes watched in 12
  months, 50 GB of other files. The team can give a page others
  (`setLimits`, `course_limits`). At 80% and at 100% its owner and admins get
  an email, once a month each. At the limit new uploads are refused, and with
  the watched minutes used up `courseSalesPaused` is true: sell nothing new.
  **Nobody who is learning is ever cut off.**
- The player adds what was watched with `addPlayed` ([The
  player](#the-player)): the limits, the cost and the pause count only that.
- The team hears of a month's video past $100 and $500, at list prices, as an
  error named `CourseVideoCost` (so by email, [DEPLOY.md](DEPLOY.md)) and in
  its Slack.
- A file nothing shows goes 30 days after it was last shown, counted by the
  nightly look (`noteUnused`), never one that a published version shows.

**What runs where**

- The app: the routes under `api/sites/<workspace>/courses/media`, the
  actions in `sites/[workspaceId]/courses/media-actions.ts`, both through
  `course-files-here.ts` (switch, role, speed), and `api/webhooks/video`.
- `courses-checker/`: the malware check, a queue and ClamAV in a container.
  Every hour it looks for files it wasn't told of. One it can't check for a
  day is refused.
- The sites Worker, at 03:00 UTC: `courseMediaNight`.
- Tests: `madeUpMux`, `madeUpBucket` (`src/test/course-files.ts`) and
  `e2e/stand-in-mux.mjs`. On a computer: the settings in `e2e/e2e.env`.

**Functions.** A client file may import those marked (browser).

| Function                                                                          | File                   | What it does                                                                                                |
| --------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------- |
| `courseMedia`                                                                     | `course-media.ts`      | All a creator does with files: `start`, `finish`, `list`, `rename`, `remove`, `watch`, captions, `videoUse` |
| `uploadMedia`, `askAgain`, `mediaStatus`, `listMedia`                             | `media-upload.ts`      | (browser) Sends a file, and asks how files are doing                                                        |
| `viewOf`, `statusOf`, `stillOnItsWay`                                             | `media-view.ts`        | (browser) A file as its creator sees it                                                                     |
| `refuse`, `refusalWords`, `sizeWords`                                             | `media-view.ts`        | (browser) Why something can't be done, in words                                                             |
| `mediaJson`                                                                       | `media-answer.ts`      | The same as a route's answer                                                                                |
| `fileLink`, `answerOf`                                                            | `file-links.ts`        | A short signed link to a checked file, and how it's answered                                                |
| `lessonTranscript`, `trackText`                                                   | `lesson-text.ts`       | What is said in a video or sound, to read, and one track's file for the player                              |
| `readCues`, `cuesToVtt`, `transcriptOf`, `cleanTranscript`, `bytesOf`             | `captions.ts`          | (browser) Captions read, written, and as paragraphs                                                         |
| `autoCaptions`, `automaticLanguage`, `captionTag`                                 | `caption-languages.ts` | (browser) Languages                                                                                         |
| `typeOf`                                                                          | `file-types.ts`        | What a file is, by its first bytes                                                                          |
| `checkFile`, `giveUpChecking`, `standInScan`                                      | `file-check.ts`        | The malware check                                                                                           |
| `syncVideo`, `removeAtHost`, `dropRefused`, `uploadKey`                           | `video-sync.ts`        | Brings a video's row in line with its host                                                                  |
| `takeHostMessage`                                                                 | `video-message.ts`     | A message from the host                                                                                     |
| `courseMediaNight`, `deleteRemoved`                                               | `media-night.ts`       | The nightly look, and deleting bytes                                                                        |
| `courseSalesPaused`                                                               | `video-use.ts`         | Whether a page's courses take no new buyers for now                                                         |
| `limitsOf`, `setLimits`, `measure`, `measureAll`, `yearFrom`, `monthOf`, `costOf` | `video-use.ts`         | Limits, use and cost                                                                                        |
| `videoUseEmail`                                                                   | `video-use-email.ts`   | The email at 80% and 100%                                                                                   |

## The player

A lesson's video or sound plays in a frame, from an address of its own:
`play.levuche.page`, or `sites-dev.levuche.com/play` on dev. So the lesson's
own page runs no script, and the player's can't touch it. The sites Worker
answers there (`sites/src/play.ts`); no creator can have the name.

```ts
const address = await playerAddress(env, sitePlayerBase(env, url), {
  who: { t: 'learner', enrolment: standing.enrolment.id },
  ...{ siteId, course: courseId, item: itemId, version: versionId, media },
  ...{ sound: block.type === 'audio', title, accent: '#0f766e', theme: 'auto' },
  ...{ language, next: { title: 'Bends', path: '/account/course/…' } },
});
```

```html
<iframe
  src="{address}"
  title="{title}"
  allow="{PLAYER_ALLOW}"
  allowfullscreen
></iframe>
```

- Call it each time the page is drawn, after `itemOpen` (a learner),
  `mayPreview` (`who: { t: 'preview' }`) or the team's role
  (`{ t: 'team' }`, with `appPlayerBase()`; `media` and `siteId` are enough).
  Null means `COURSE_SECRET_1` isn't set: say the film isn't available.
- The page around it lets it in with `frame-src <base>/` and is never cached.
- The player fills its frame. Give a video its own shape (`width`, `height`),
  and sound `PLAYER_SOUND_HEIGHT` pixels.
- A page with a script may listen for `{ from: 'levuche-player', is:
'done' }` and `{ …, is: 'position', seconds }`. They go to its exact origin
  and nothing else ever does. A page without one shows "done" when it's
  opened again.

**Passes.** Who, which film, on which page and until when are sealed with the
Worker's secret (`player/pass.ts`). One made for one use opens no other:

| Pass    | Works for                 | Opens                                   |
| ------- | ------------------------- | --------------------------------------- |
| `open`  | 1 hour                    | the player's page, in a frame only      |
| `play`  | 24 hours (the team's: 12) | what the open page asks and tells       |
| `words` | 24 hours                  | one file of captions                    |
| `sound` | 5 hours                   | one sound file, from the private bucket |

**Who may watch** is asked when it opens and each time the film's address is
renewed, ten minutes before it ends (`filmFor`). Access that was taken back
stops there, so an open film may go on for the life of one address, five hours
at most. A film of an older published version goes on for whoever has that
page open. While the learners' database can't be asked, whoever a lesson's
page just let in goes on.

**What was watched.**

- Every 15 seconds, at a pause, at the end and when the page is left, the
  player sends the parts that really played. `saw` holds them to what the time
  since its last message allows, at twice the speed and a quarter over, and
  keeps them as bits (`saveFilm`). It keeps honest people right. It's no proof.
- When the lesson's rule is "watched so much", it's set done there, and
  `recount` counts the course again. `saw` answers `finishedNow` once, for
  whoever sends the course's last email and certificate.
- Seconds played go to `addPlayed`, a part seen twice twice, as the host
  bills. The team's looks and free lessons count there and nowhere else.
- What nobody heard waits in the page, and in the tab (`sessionStorage`) when
  the page closes. It's sent when somebody answers again.
- `allow_skip: false` on a video holds the learner at the furthest second
  they've seen, until they've seen all of it or the lesson is done.

**Two at once.** A third player of one learner stops the oldest at its next
message, and it offers "Watch here". One that closed says so. One that was cut
off loses its place after a minute.

**What it loads**: our script, hls.js and its worker, each by its exact
address, and the film from its host. No inline code, no cookie, no referrer.
Speed, volume and captions are remembered in the tab and go with it. hls.js is
loaded except in Apple's browsers, which play the stream themselves: there the
quality is the browser's to pick, and our menu leaves it out.

**Code.** `sites/src/player/`: `player.ts` is the page, `teller.ts` what it
tells and keeps, `logic.ts` the rest as plain functions. `npm run
sites:player` builds them, with hls.js, into files named by their hash. Words
are in `src/lib/player-copy.ts`. Try it in real browsers after a change,
iPhone included: the tests have no decoder for videos.

| Function                                        | File                 | What it does                                                            |
| ----------------------------------------------- | -------------------- | ----------------------------------------------------------------------- |
| `playerAddress`                                 | `player/address.ts`  | The address for a frame                                                 |
| `sitePlayerBase`, `appPlayerBase`, `playerBase` | `player/address.ts`  | Where the player stands, for the sites Worker and for the app           |
| `seal`, `unseal`                                | `player/pass.ts`     | Makes and opens a pass                                                  |
| `filmFor`                                       | `player/film.ts`     | The film if this watcher may see it now, or `shut`, `again`, `not-here` |
| `started`, `saw`                                | `player/watching.ts` | What a player tells                                                     |
| `possible`, `canWatch`, `startAt`, `furthestIn` | `player/claims.ts`   | What can be true of it, and where to go on                              |

## The switch

`coursesOn(env)` (`src/lib/selling/switches.ts`) is the deploy's `COURSES`:
off, there is no course screen, no course section and no courses guide in
Help. The guide is chosen when the app is built, so the build needs it too. `coursesOpen` also asks
selling's own switches and `ops_flags.courses`, which the team flips with no
deploy (`setCoursesSwitch`; no button yet). Off, no course is sold. People who
have one keep it: a learner's page never asks either.

## Erasing

- Buildbase erased a buyer: `eraseOrders` forgets their learning with their
  orders. Somebody who bought for themselves is forgotten whole at that
  seller. The giver of a gift isn't the one who learns, so only the tie to
  them goes. While the learners' database can't be asked, the erasure isn't
  called done, and is tried again.
- "Delete my learning data" on a learner's page (to come) calls
  `eraseLearners`.
- A page removed for good: `purgeDeletedSites` leaves one alone while anybody
  may come in, or while nobody can tell. Then its lesson files, its people and
  its courses go; films stay marked as removed for the job that deletes them
  at the video's host.

## Tests

`courseWorld()` (`src/test/course-world.ts`) makes a page that sells, both
databases and every store, with a clock the test moves.
`scenarios.test.ts` has twenty stories (two purchases, refunds, two devices,
two publishes), `shapes.test.ts` builds whole courses of many kinds and learns
them, `docs.test.ts` keeps this file whole.
