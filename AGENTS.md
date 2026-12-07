# Notes for coding agents

Follow the shared standards in [petravanta/general STANDARDS.md](https://github.com/petravanta/general/blob/main/STANDARDS.md)
(locally `../general/STANDARDS.md`). Only Wardrobe specifics are here.

- **Static files, no build step**: `index.html` holds the markup and loads the shared look (`../general/shared/theme.css`),
  `css/app.css`, then the shared libraries (`google-token.js`, `drive-store.js`, `local-day.js` from `../general/shared/`) and
  the `js/*.js` files with plain `<script>` tags in the order listed there, and last the shared `app.js` (Back, hub link,
  theme switch, version footer, service worker). They are classic scripts sharing one global scope, so a file may use
  functions from any other at run time, but code that runs while a file loads can only use files above it. `js/start.js`
  comes last of ours. Shared code is loaded by URL, never copied (STANDARDS, *Shared code*); the paths are relative so
  the locally hosted copy works too. A new file needs its `<script>` tag and an entry in `sw.js` (`APP_SHELL`).
- **Back**: `openDrawer()` pushes one `BackStack` layer for the drawer (re-rendering it reuses it) and `closeDrawer()`
  closes it; a product's sampler pushes its own (`sampLayer`), so Back steps back to the product. The photo close-up (`Zoom`) has its own layer.
- **Accent**: slate, `#475569` light / `#a5b4c8` dark.
- **Built-in knowledge** is in `data/*.json` with schemas in `data/schema/`. Run `node scripts/check-data.js` after
  changing data. Item records refer to entries by id; ids are never renamed or reused.
- **User data**: `localStorage` key `wardrobe.data`; Drive file `petravanta/Wardrobe/Wardrobe data.json` (app id `wardrobe`, key prefix
  `wardrobe.drive`). Lists: `items`, `outfits`, `wears`, `words`, `cosmetics`, `looks`, `skincare`, `routines`; settings include `showSpicy`, `filters`, `sort`, `sortReverse`,
  `groupBy`, `cos` (the Make-up tab's view and filters), `thumbSize` (`s`, `m`, `l`), `brushes` (default brush per How to apply step), `brushKinds` (default brush per brush type id), `autoCutout` (unset means on), `colourSeason`, `styleType`, `essence`, `essence2`, `photosAlbum` and `photosAccount`. Merge rules are
  `mergeDocs()`.
- **Photos**: bytes live in IndexedDB database `wardrobe` (`photos` full size, `thumbs` 400 px), keyed by the photo
  id stored on the item. Every way of adding a photo goes through `Photos.add()` / `takePhotos()`.
- **Clean background**: `Cutout` / `cleanBackground()` in `js/cutout.js`, the model in `cutout-worker.js`, the library
  bundled in `vendor/background-removal.js` (generated, don't edit; rebuild steps in the README). A cut-out is a
  photo with `role: 'cutout'` and `from`; the original is never replaced. `sw.js` caches `staticimgly.com` cache-first,
  on purpose. Photos never leave the device for this.
- **What I wore**: `Recognise` / `woreFromPhoto()` / `saveWore()` in `js/wore.js`, the models in `recognise-worker.js`
  (transformers.js bundled unchanged in `vendor/transformers.min.js`). The confirm screen always comes before anything
  is saved. Photo vectors are `photo.vec` and `item.seen`, tagged with `EMBED_ID`; bump it whenever the embedding model
  or its precision changes. A piece's kind maps to `region`s in `data/types.json` through `KINDS`. Items made from a
  crop carry `followUp: true` until a clean photo is added. Outfits can have photos (`role: 'worn'`), which `GPhotos`
  uploads like item photos.
- **Wear photos**: a wear's own photo is `wear.photo`, but the photo record always lives in its outfit's `photos`
  (`role: 'worn'`) so `GPhotos` and merges see it; never store a photo only on the wear. `wearPhoto()` pairs older wears.
- **Outfit figure**: `outfitFigure()` places items by `regionOf()` (never by type id); a new region needs a place in
  `FIG_REGION`/`FIG_BANDS` or it falls into the side column. A hand layout (`outfit.layout`, from `Arrange`) wins over the
  region placement; saving it keeps entries of hidden spicy items untouched.
- **Closet review**: `filters.missing` holds checks from `MISSING`/`LACKS` (`photo`, `price`, `brand`, `gender`,
  `size`, `colour`, `purchased`); an item shows when it lacks any. A new check needs an entry in both.
- **Next and back**: `closetOrder()` is what the closet shows, in order; `itemForm(it, nav)` keeps the list in `itemNav`
  while stepping. The close-up gets the same list when opened from a closet card.
- **Turning photos**: `rotatePhoto()` never edits bytes in place: it adds turned copies (new ids, no `mediaItemId` or `vec`),
  swaps them into the form and the saved item, then drops and unlinks the old ones.
- **Cost and wear**: `js/stats.js` (`itemStats()`, `costChart()`, `renderBreakdown()`). The chart uses `matches()` and
  `groupItems()`, so it follows the closet's filters and group setting; it is drawn at its on-screen width.
- **Purchase date**: `item.purchased` is `YYYY-MM-DD` from a date input; older month-only values are kept, never rewritten.
- **Missed pieces**: `WoreCrop` adds a hand-drawn piece (`manual: true`) to `wore.pieces`; its `vec` may be null when the
  model can't run, so `rankFor()` and `saveWore()` must cope with that.
- **Figure editing**: in the large outfit figure, double-click / tap / Enter on a piece opens `itemForm()` with
  `outfitReturn` set, and `closeDrawer()` reopens the outfit. Never while `Arrange` is on. The ✎ on an item in the outfit
  panel's picker does the same with `outfitReturn.draft` (the unsaved form), which `closeDrawer()` reopens instead.
- **Outfit panel**: `outfitForm()` opens `openDrawer(html, 'outfit-panel')`; the picker's selection lives in its `sel`
  set, not in the DOM. Saving keeps items hidden by the spicy setting in the outfit.
- **Type filter**: `filters.types` holds category ids (a group in `data/types.json`: every type in it matches) and type
  ids, OR among them; `migrateTypeFilter()` turns an older one-category `filters.group` into it. `typePicker()` builds it.
- **Size filter**: `filters.sizes` holds `"system:value"` keys (compared case-insensitively); `migrateSizeFilter()`
  turns an older `filters.size` string into them.
- **Spicy**: anything with `spicy: true` must stay out of every view, stat, search and share export while
  `settings.showSpicy` is off. Use `visible(item)`.
- **Google Photos**: `GPhotos` in `js/gphotos.js` (README, *Google Photos*). Its own token with the Photos scopes under
  `localStorage` key `wardrobe.photos`. Never add Photos scopes to the shared `google-token.js`: that would change
  consent for every app. A photo's `mediaItemId` is never dropped by a merge (`keepMedia()`), so nothing uploads twice.
  `GPhotos.pick()` (Picker API) returns `File`s that go through `takePhotos()`, the same path as *Add photo*; it needs
  a window opened on the tap (`pickPhotos()`), and buttons that open Google windows carry `data-gphotos` so the
  token-renewal tap listener leaves them alone. Uploads carry `describe()` as their description; `photo.mediaDesc`
  records it, and older or renamed ones are patched. `regenerable()` crops (What I wore, with `from`/`box`/`of`) never
  upload: `regenCrop()` cuts them again, or `cropView()` shows that part of the outfit photo.
- **Tags** (called wardrobe words before, so the code still says `word`): records in `doc.words` (`id`, `name`, `colour`,
  optional `emoji`); items and outfits hold tag ids in `.words`. Rename and colour live on the tag only. `deleteWord()`
  strips the id from every item and outfit. Ids with no tag are skipped (`wordsOf()`). The forms use the picker in
  `js/tags.js` (`wordsField()` / `formWords()`). `item.gender` only holds ids from `data/gender-tags.json`;
  `migrateGenderTags()` (in `upgrade()`, once the built-in lists are loaded) turns any other value into a tag with an id
  made from its name, so every device makes the same one.
- **Sizes**: a size system with `single: true` (One size) has one value, filled in by the form with the box hidden.
- **Colour season**: `renderColour()` and the `cs…` functions in `js/colour.js`, data in `data/colour-seasons.json` and
  `data/colour-quiz.json`. Only `settings.colourSeason` (a season id) is saved. A photo used for sampling lives only on
  the sampler's canvas: never pass it to `Photos.add()`, IndexedDB, Drive or Google Photos, and never save answers or
  samples. On the Colour tab a drop goes to the sampler (capture-phase listener), never into the closet. `csDerive()` reads the samples (white-corrected colours and the answers they suggest) without applying anything; `csPhotoRank()` / `csLive()` show likely seasons as you tap; only *Suggest answers*, *Use this* and *Use these colours for my make-up face* (`settings.avatar`) act, each on an explicit tap.
- **Style tab** (`data-tab="kibbe"`, labelled *Style*): four pages in `ST_VIEWS` (`ST.view`, remembered in `localStorage` `wardrobe.kibbeView`): `type` and `recipes` (Kibbe, below), `essence` and `erecipes` (essences, after it). `renderStyle()` draws the sub-tabs and the page.
- **Kibbe pages** (Kibbe-inspired style type): `renderStyle()` and the `st…` functions in `js/style.js`, data in `data/style-types.json`
  and `data/style-quiz.json`. Only `settings.styleType` (a type id) is saved; answers live in `ST` while the page is open. Two of the Style tab's pages (`ST.view`
  `type` and `recipes`): *Kibbe* (`stTypeView()`: quiz, saved type) and *Kibbe recipes*
  (`stRecipesView()`: guidance for `ST.browse`, any type picked to try, never saved; it starts as the saved type).
  Both pick from the figure grid `stGrid(mode, sel)`: on Type `data-st-pick` saves the type (`stUse(id, true)`, keeps view and scroll),
  on Recipes `data-st-show` sets `ST.browse`. Row picks use `data-st-pick` with slashes, so the handler tells them apart.
  Answers score four axes (`length`, `breadth`, `sharp`, `soft`; each axis averages only the answers that set it) and
  `stRank()` takes the nearest `traits`. Template pieces name ids from `data/types.json` (a category matches all of it);
  `stFits()` fills them from the closet, palette items first when a colour season is set. Picks per row are `ST.picks` (`stChosen()` fills unset rows with defaults; never saved). *Start an outfit* only opens
  `outfitForm()`, it saves nothing. **Figures**: `stFigure()` in `js/style-art.js` draws each type's flat look (body from `traits`, three looks side by side (`figure.looks`, one per outfit template in the same order, which `check-data.js` checks; `stDraw()` draws one, the phone gallery only the first) whose `pieces` go through the garment vocabulary `ST_G`; shoes are drawn for the right foot and mirrored, skin and hair from `avatarColours()`); a new garment needs an `ST_G` entry and the schema's enum. **Copyright**: every description, question, template and pattern note is original
  to this app. Never copy text or diagrams from any book or site about the system, never call it official or imply
  endorsement; the type names are fine. Keep it labelled Kibbe-inspired.
- **Essence pages** (essence-inspired style essences): `esView()` / `esRecipesView()` and the `es…` functions in `js/essence.js`, data in
  `data/essences.json` and `data/essence-quiz.json`. Only `settings.essence` and `settings.essence2` (ids; the second is `''` or differs from the first) are saved,
  by `esUse()`; answers live in `ES` while the page is open. Each answer's `scores` add points per essence; `esBlend()` takes the top as primary and the
  second when it has at least half as much (and ≥ 1.5). Essence recipes shows `ES.browse` blended with `ES.blend` (`null` = your own second when browsing your
  primary), never saved. Figures reuse `stFigure()` (essence `traits` only shape the drawing), and templates reuse `stOutfits(t, 'e:')`: picks, `data-st-pick`
  and `data-st-outfit` keys carry `e:` in front of the essence id and `stOwner()` resolves them. Same copyright rule as Kibbe: all text original, labelled
  essence-inspired, John Kitchener mentioned only as an often-credited influence, never as an endorsement.
- **Make-up**: `js/cosmetics.js` (README, *Make-up*): `renderCosmetics()`, `cosForm()` (the open product is `cosEditing`,
  never `editing`), and the sampler `cosSampler()` (`cosSamp` while open; its × and Esc go back to the product). Its
  photos go through `Photos.add()` in `cosTake()`, and `GPhotos` finds them through `photoOwners()`: anything new that
  holds photos must be added there. A drop on the Make-up tab, or with a product open, goes to make-up (capture-phase
  listener), never into the closet. `closeDrawer()` calls `cosClosed()`, which drops the photos of a new product that
  was never saved. Shade colours come only from pixels on the canvas: no model, nothing sent anywhere. The sampler works
  on `sampList()` / `sampPhoto()`: a product's shades, or a swatch sheet's rows (`cosSamp.sheet`), whose photo stays in
  memory and is never stored: `sheetSave()` stores one crop per swatch on its product. `sampZoom()` keeps the spot under
  the pointer still; touch pans by hand, so the canvas has `touch-action: none`.
- **Looks**: `js/looks.js`: `renderLooks()` (the Make-up tab's *Looks* view) and `lookForm()` in the outfit panel layout
  (`lookEd` while open; `closeDrawer()` clears it). Zones come from `data/face-zones.json`; `lookFace()` draws each zone
  id, so a new zone needs a place in it. A zone keeps its `hex` so a look survives its product being deleted.
  `shadeUses()` and Suggest only take shades whose colour suits a zone (`zoneMiss()` ≤ 6). `gapRows()` (Shades view, placed by `shadeTiles()` under the first shelf whose type fits each zone; `cos.gapsOff` hides them) and the look picker use
  `zoneMissing()`: season targets no `zoneHave()` colour comes near (only ✓ shades, each `parts` colour of a multicolour one). Multicolour shades keep `parts` and `multi`; `hex` stays the main colour,
  so anything else that matches colours (looks, the Colour tab) reads `hex`, and anything that draws one uses `shadeBg()`.
- **Vibes**: `data/vibes.json` (`look.vibe`). A vibe with `seasons` is only offered for those (`vibesFor()`; a look keeps the one it has); `linerStyle` / `lidStyle` are the styles a new look in it starts with and `styles` those its variations may try; a zone rule's `range` replaces that part's lightness range in `lookSuggest()`. `vibeScore()` is relative to `vibeRange()` (the zone's season targets and
  your suited shades), so a vibe never adds colours outside the season. Suggest with a vibe takes only shades scoring
  ≥ `VIBE_FIT` (not for `ownFirst` zones), else a season colour. `zoneFit()` badges are information only; never block
  a choice on them. In the editor, chips that score ≥ `VIBE_FIT` get `vibe` and the rest `off-vibe` (faded, never hidden).
  `lookStart(season)` is the New look screen (`lookStarts` holds its drafts, each with up to `START_VARS` (10) `vars` from `startVars()`: the closest match, then one per season key colour placed by `startAnchor()` on `ANCHOR_ZONES` (passed to `lookSuggest()` as an `own` zone, then marked `auto`; `anchor` names the card and is stripped before the editor opens), then random; `startStep` 0 is the season grid (`startSeasonGrid()`), 1 the vibe, 2 the variations, all drawn through `startPanel()`; `startSel`/`startVar` are the picks, handled by its own capture-phase click listener; `startSeason` is its season picker, reset by
  *New look*). `lookNotes(l)` / `lookNotesHtml(l)`: the vibe's `mood` and `where`, then up to three notes from the look's traits (`anchor`, `lidStyle`, `linerStyle`, `waterline`, lip lightness, shiny finishes), shown under the pick in `lookStart()` (on its cards too: `vibeNote()`, `varNote()`, `.card-note`; at ≤760px the cards are rows and the big pick's notes hide, with `.start-vibe-note` above the variations) and in `lookForm()`; all text is original. A season's or vibe's `skip` (zone id → why) is a part it usually leaves out: `zoneSkip()`; Suggestions leave
  it empty and the editor says why, but it can still be filled. Parts you pick carry `own: true`; `lookSuggest()` redoes every other part on a vibe or season change and on
  *Shuffle*, so older saved looks regenerate too); `own` and `none: true` (left out) parts are kept. `lookFace()` uses viewBox `0 0 300 290`: the nails are on a line-art hand beside the head. Eyes are drawn per side with `d` (-1 left, 1 right; the outer corner is `cx + d*21`), so anything asymmetric (wing, smoky lid, inner corner) must use it. A zone's `not` leaves out types its group would take (`zoneTypeOk()`; Lips leaves `lip-liner` out), and `match` (Lip liner: `lips`) makes it follow another zone: `lookSuggest()` skips it and `lookMatch()` (`matchFor()`, values with `match: true`) fills it at the end of Suggest, on `setZone()` and when `lookForm()` opens; a picked (`own`) or left-out one stays, and `data-look-unpin` (the *Match my lipstick* chip) goes back to matching. Zones marked `optional` (browbone, inner) are only suggested when the vibe has a rule for them; `prefer` is the first sort key for `ownFirst` zones.
- **Review**: `lookReview(l)` in `js/looks.js` (drawer class `review-panel`; `lookRev` holds the look while open), opened by `[data-look-review]` (a look id on the card's Review button, empty in the editor, which reviews `lookRead()`, unsaved too). Read-only, the whole look whatever How to apply has ticked: `lookMatch()` runs first; the face is `lookFace(l, true, null, true)` (`clean`: no dashed outlines for empty parts, nothing to tap) with `eyesBtn()` and `faceWake()`; one row per zone with a colour, products only (no brushes for now); `[data-rev-edit]` reopens `lookForm()`, `[data-rev-apply]` opens How to apply with the look as `applySt.draft`. At ≥900px the drawer is wide and `.rev-head` is `display: contents`, so `.rev-face` takes the left column (large, sticky) and the rest the right.
- **How to apply**: the Make-up tab's `apply` view, `renderApply()` / `applyPane()`; state in `applySt` (look id, an unsaved
  `draft` from the editor, `shown` step ids, never saved). `lookFace(l, true, shown)` draws only the shown parts;
  `applyPlay(id, loop)` fades a part in with a brush on `BRUSH[zone]` (SMIL animateMotion; `BRUSH.set` for setting powder, which has no zone); Show me loops it (`applySt.playing`, picked up again after a render by `applyResume()`) over a dashed `AREA[id]`, and nails go through `paintNails()` (`NAILS` and the thumb must match the hand in `lookFace()`; paints go in the nails' own group, so they follow the hand's tilt), steps from `data/application.json`,
  shapes from `data/face-shapes.json` (`quiz` answers for `shapeQuiz()`, shown in Settings by `avatarSettings()` with `applySt.quiz` as its state, `outline` for `faceOutline()`, which every face chart uses). Tools are make-up types in the `tools` group (plus `fingers`): a step names the kinds; `brushesFor()` offers your brushes of those kinds and `brushPick()` pre-selects `settings.brushes[step id]` (tapping a `[data-brush-pick]` chip sets it), else `brushKind()` (your default of one of the step's kinds, `settings.brushKinds`, set by the brush form's *My default of this kind* in `cosSave()`, which also moves or clears it), else the first. Mascara has no zone: `BRUSH.mascara` and `MASCARA_HEX()`, and `lookFace()` darkens the lashes when `shown` has `mascara`. **Leave out**: `lookOut()` / `outShade()`; `zoneSkip()` checks your opt-outs first.
- **Make-up face**: `avatarColours()` (skin, eyes, hair, natural lips: `settings.avatar` hex, else the season's `skin`/`eyes`/`hair`/`lips`), set in
  Settings (`avatarSettings()`). `faceWake()` opens every big chart's eyes now and then (class `awake`, `.eye-open` over `.shut`)
  (more often while the editor is open) and the irises follow the pointer; nothing runs with reduced motion. The liner group (`linerG`) is drawn under `.eye-open`; the lid is a horizontal gradient per eye (`lidH…`, densest outside) under a vertical fade mask (`lidFade`/`lidFadeS`), never flat colour. Smoky is an eyelid style (`lidStyle: 'smoky'`); `lookForm()` turns an old `linerStyle: 'smoky'` into it. Brows are drawn in the hair colour. Lashes are in `MASCARA_HEX()` on every chart; in How to apply (`shown`) they stay bare (hair colour, thin) until the mascara step. Liner options: `linerStyle` (`wing`: `wing()`, a filled tapered flick from the outer corner, drawn the same for closed and open eyes; unset is a line) and `waterline` (drawn inside `.eye-open`). `settings.eyes` (`open`, `closed`, unset blinks) is set by the `[data-eyes]` button (`eyesBtn()`, capture-phase listener, `eyesApply()`); `faceWake()` and `lookFace()` respect it.
- **Skincare**: `js/skincare.js`, the Make-up tab's `skin` view (`renderSkincare()`). Lists `skincare` (products: `step`, `ingredients`, optional `when`) and `routines` (`name`, `when`, `steps: [{ p, freq }]`); settings `skinType`, `skinGoals`. Data in `data/skincare-steps.json`, `skincare-ingredients.json` (`clashes` must go both ways; `scripts/check-data.js` checks), `skin-goals.json`, `skin-types.json`. `skSuggest()` builds routines with `skBuild()` (one product per step, two serums, no clashing pair); `skGaps()` names kinds and ingredients only, never brands or products. Steps with `removal` (removers, oil cleanser) also make the *Make-up off* suggestion. Products hold `photos` (`role: 'skincare'`, `skTake()`; `skEditing` is in `photoOwners()` and `GPhotos` handles the `skincare` list; `skClosed()` drops a never-saved product's photos). Nothing but photos (through Google Photos, as for make-up) leaves the device.
- **Crop**: `js/crop.js`. `cropBtn(id)` on every photo strip; `cropOwner()` finds the open form (`skEditing`, `cosEditing`, `editing`). A crop is a new ordinary photo (same role, `cropOf`, `cropBox` in the original's pixels) inserted before its original, never `role: 'crop'` (that is What I wore's regenerable kind). Re-cropping replaces the crop and drops the old one; a crop's original may be on another product (`photoRec(cropOf)`). `cropStart()` is the cropper (one frame, or `multi` for `cutSeveral()`, which makes one cosmetic per frame with `fromSha`, `fromLook`, `cropBox` and stores no original). Duplicates: `photoIntake()` in `cosTake()`/`skTake()` fingerprints each photo (`photoSig()`: `sha`, `look` dHash; stored on the photo record) and `photoMatch()` finds one on make-up or skincare (exact sha, or `look` within `LOOK_NEAR` bits, worked out from the stored copy for older photos); `photoDups()` crops from it instead of storing it again (asks first for a lookalike).
- **Brushes**: cosmetics whose type is in the `tools` group (`isTool()`) are their own view (`renderBrushes()`, `cosF().view === 'brushes'`, search `bq`), kept out of Products, Shades and the type filters; `cosForm()` drops shades, finishes and *Opened* for them and offers only tool types (`cosTypeOptsFor('brushes')`). Same `doc.cosmetics` list, so `brushesFor()` is unchanged.
- The design and roadmap are in the README (*Next steps*).

Checked against General as of 2026-11-28.
