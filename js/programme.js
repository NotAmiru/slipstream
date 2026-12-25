// The training programme: workouts, exercise notes, progression steps and video links,
// and one way to look up a workout whether it is built in or the user's own.

const OVERRIDES = {
  'Wall sit': { min: 30, max: 60, time: true },
  'Hanging knee raise': { min: 8, max: 12, time: false },
};

// A swap takes on the target of the slot it fills, unless listed above.
const slot = (name, sets, min, max, time, rest, swaps = []) => ({
  name, sets, min, max, time, rest,
  swaps: swaps.map((s) => ({ name: s, min, max, time, ...OVERRIDES[s] })),
});
const reps = (name, sets, min, max, rest, swaps) => slot(name, sets, min, max, false, rest, swaps);
const secs = (name, sets, min, max, rest, swaps) => slot(name, sets, min, max, true, rest, swaps);

export const KIND_LABEL = Object.freeze({ gym: 'Gym', home: 'Home' });
export const DEFAULT_PLAN = Object.freeze([0, 1, 2, 3, 4, 5, 6]);

export const WORKOUTS = [
  {
    id: 0, title: 'Upper body A', kind: 'gym',
    focus: 'Chest, back, shoulders and arms',
    warmup: '5 minutes on the rower or bike, then 2 lighter sets of your first lift.',
    exercises: [
      reps('Barbell bench press', 3, 6, 8, 150, ['Dumbbell bench press', 'Chest press machine']),
      reps('Seated cable row', 3, 8, 10, 120, ['Chest-supported row', 'One-arm dumbbell row, each side']),
      reps('Dumbbell shoulder press', 3, 8, 10, 120, ['Shoulder press machine']),
      reps('Lat pulldown', 3, 8, 12, 90, ['Close-grip pulldown', 'Pull-up']),
      reps('Dumbbell lateral raise', 3, 12, 15, 60, ['Cable lateral raise, each side']),
      reps('Triceps pushdown', 2, 10, 15, 60, ['Overhead cable triceps extension', 'Lying dumbbell triceps extension']),
      reps('Dumbbell curl', 2, 10, 15, 60, ['Cable curl', 'Hammer curl']),
    ],
  },
  {
    id: 1, title: 'Lower body A', kind: 'gym',
    focus: 'Quads first, then hamstrings and calves',
    warmup: '5 minutes on the bike, 10 bodyweight squats, then 2 to 3 lighter sets of your first lift.',
    exercises: [
      reps('Barbell back squat', 3, 6, 8, 180, ['Leg press', 'Goblet squat']),
      reps('Romanian deadlift', 3, 8, 10, 120, ['Dumbbell Romanian deadlift']),
      reps('Leg extension', 3, 10, 15, 90, ['Dumbbell split squat, each side']),
      reps('Lying leg curl', 3, 10, 12, 90, ['Seated leg curl']),
      reps('Standing calf raise', 3, 10, 15, 60, ['Seated calf raise']),
      reps('Cable crunch', 2, 10, 15, 60, ['Hanging knee raise']),
    ],
  },
  {
    id: 2, title: 'Home core and cardio', kind: 'home',
    focus: 'Core and conditioning that leaves your arms fresh',
    warmup: '2 minutes marching and 8 slow cat-cows.',
    exercises: [
      secs('Fast march on the spot', 3, 40, 60, 30, ['High knees']),
      reps('Dead bug, each side', 3, 8, 12, 45, ['Bird dog, each side']),
      secs('Shadow boxing', 3, 40, 60, 30, ['Step jacks']),
      secs('Side plank, each side', 3, 20, 40, 30, ['Plank']),
      secs('Mountain climbers', 3, 30, 45, 45, ['Bear hold']),
    ],
  },
  {
    id: 3, title: 'Upper body B', kind: 'gym',
    focus: 'Back and upper chest, then arms',
    warmup: '5 minutes on the rower, 10 arm circles each way, then 2 lighter sets of your first lift.',
    exercises: [
      reps('Barbell row', 3, 6, 8, 150, ['Chest-supported row', 'Seated cable row']),
      reps('Incline dumbbell press', 3, 8, 10, 120, ['Incline chest press machine']),
      reps('Close-grip pulldown', 3, 8, 12, 90, ['Lat pulldown', 'Pull-up']),
      reps('Cable fly', 2, 12, 15, 60, ['Pec deck']),
      reps('Face pull', 3, 12, 15, 60, ['Reverse pec deck']),
      reps('Hammer curl', 2, 10, 15, 60, ['Dumbbell curl', 'Cable curl']),
      reps('Overhead cable triceps extension', 2, 10, 15, 60, ['Triceps pushdown', 'Lying dumbbell triceps extension']),
    ],
  },
  {
    id: 4, title: 'Lower body B', kind: 'gym',
    focus: 'Glutes and hamstrings first, then quads',
    warmup: '5 minutes on the bike, 10 glute bridges, then 3 lighter sets of your first lift.',
    exercises: [
      reps('Deadlift', 3, 5, 6, 180, ['Trap bar deadlift', 'Romanian deadlift']),
      reps('Leg press', 3, 8, 12, 120, ['Dumbbell split squat, each side', 'Goblet squat']),
      reps('Barbell hip thrust', 3, 8, 12, 90, ['Cable pull-through']),
      reps('Seated leg curl', 3, 10, 15, 90, ['Lying leg curl']),
      reps('Seated calf raise', 3, 12, 15, 60, ['Standing calf raise']),
      secs('Plank', 3, 30, 60, 60, ['Hanging knee raise']),
    ],
  },
  {
    id: 5, title: 'Home full body', kind: 'home',
    focus: 'Bodyweight strength, floor and wall only',
    warmup: '2 minutes marching, 10 arm circles each way, 10 easy squats.',
    exercises: [
      reps('Push-up', 3, 8, 15, 75, ['Knee push-up', 'Wall push-up', 'Close-hand push-up']),
      reps('Slow bodyweight squat', 3, 12, 20, 60, ['Wall sit', 'Jump squat']),
      reps('Pike push-up', 3, 6, 12, 75, ['Plank to downward dog']),
      reps('Reverse lunge, each side', 3, 8, 12, 60, ['Split squat, each side']),
      reps('Lying W raise', 3, 10, 15, 45, ['Reverse snow angel']),
      reps('Glute bridge', 3, 12, 20, 45, ['Single-leg glute bridge, each side']),
    ],
  },
  {
    id: 6, title: 'Home mobility', kind: 'home',
    focus: 'An easy recovery day to loosen up',
    warmup: 'None needed. Move slowly and stop before anything hurts.',
    exercises: [
      reps('Cat-cow', 2, 8, 10, 15),
      reps('Lunge and rotate, each side', 2, 5, 6, 20),
      secs('Kneeling hip flexor stretch', 2, 60, 90, 15),
      secs('Lying hamstring stretch', 2, 60, 90, 15, ['Figure-four glute stretch']),
      reps('Open book, each side', 2, 6, 10, 15, ['Wall slides']),
      secs('Wall calf stretch', 1, 60, 90, 15),
      secs("Child's pose", 1, 60, 90, 0),
    ],
  },
];

// name: [note, step in kg or null for no weight, video link or null]
const NOTES = {
  'Barbell bench press': ['Feet flat, shoulder blades squeezed together. Lower the bar to mid-chest, then press up and slightly back. Use safety arms or a spotter.', 2.5, 'https://www.youtube.com/watch?v=3nMJyvfNBek'],
  'Dumbbell bench press': ['Log the weight of one dumbbell. Lower until your hands are level with your chest, elbows about 45 degrees from your body.', 2, null],
  'Chest press machine': ['Set the seat so the handles line up with mid-chest. Keep your shoulders back against the pad.', 2.5, null],
  'Seated cable row': ['Sit tall and pull to your lower ribs. Pause, then let your arms straighten fully without rounding your lower back.', 2.5, 'https://www.youtube.com/watch?v=f_r95UajQcg'],
  'Chest-supported row': ['Keep your chest on the pad and drive your elbows back towards your hips.', 2.5, null],
  'One-arm dumbbell row, each side': ['Brace a hand on the bench. Pull the dumbbell towards your hip, not your armpit.', 2, null],
  'Dumbbell shoulder press': ['Log the weight of one dumbbell. Bench almost upright, ribs down. Press overhead without arching your back.', 2, 'https://www.youtube.com/watch?v=k6tzKisR3NY'],
  'Shoulder press machine': ['Start with the handles around ear height. Press without shrugging.', 2.5, null],
  'Lat pulldown': ['Hands just wider than shoulders. Pull the bar to your upper chest, elbows down, and control it back up.', 2.5, 'https://www.youtube.com/watch?v=d3q0Sfb08b0'],
  'Close-grip pulldown': ['Neutral grip. Lean back slightly and pull to your upper chest.', 2.5, null],
  'Pull-up': ['Start from a full hang and bring your chin over the bar. Use the pulldown until you can do 4 clean reps.', null, null],
  'Dumbbell lateral raise': ['Log one dumbbell. Slight bend in the elbow, lift out to shoulder height and lower slowly. Go light.', 1, 'https://www.youtube.com/watch?v=XPPfnSEATJA'],
  'Cable lateral raise, each side': ['Cable at the lowest setting, passing in front of you. Lift out to shoulder height.', 1.25, null],
  'Triceps pushdown': ['Pin your elbows to your sides. Straighten your arms fully, then come up to about 90 degrees.', 2.5, 'https://www.youtube.com/watch?v=r5pv5ukPlPM'],
  'Overhead cable triceps extension': ['Face away from the cable. Keep your upper arms still and feel the stretch behind your head.', 2.5, null],
  'Lying dumbbell triceps extension': ['Log one dumbbell. Lower beside your ears with elbows pointing at the ceiling.', 1, null],
  'Dumbbell curl': ['Log one dumbbell. Elbows still, palms up, lower over 2 to 3 seconds.', 1, null],
  'Cable curl': ['Stand a step back from the cable, elbows by your sides, no swinging.', 2.5, null],
  'Hammer curl': ['Log one dumbbell. Palms face each other the whole way.', 1, null],
  'Barbell back squat': ['Brace your stomach, sit down between your hips and keep your whole foot on the floor. Set the safety bars just below your lowest point.', 2.5, null],
  'Leg press': ['Feet shoulder width. Lower as far as you can while your lower back stays on the pad. Do not lock your knees hard.', 5, null],
  'Goblet squat': ['Hold one dumbbell at your chest. Sit down between your knees and stay upright.', 2, null],
  'Romanian deadlift': ['Soft knees. Push your hips back with the bar close to your legs until your hamstrings stop you, then stand tall.', 2.5, 'https://www.youtube.com/watch?v=5jO4u1HFkTA'],
  'Dumbbell Romanian deadlift': ['Log one dumbbell. Slide them down the front of your legs, back flat.', 2, null],
  'Leg extension': ['Line your knee up with the machine pivot. Pause at the top and lower slowly.', 2.5, null],
  'Dumbbell split squat, each side': ['Log one dumbbell. Long stance, drop your back knee straight down.', 2, null],
  'Lying leg curl': ['Hips pressed into the pad. Curl fully and take 2 to 3 seconds down.', 2.5, 'https://www.youtube.com/watch?v=NlZeAGZ_YJw'],
  'Seated leg curl': ['Pad just above your heels, thighs held down. Curl fully, return slowly.', 2.5, 'https://www.youtube.com/watch?v=G5iP_YcDQdE'],
  'Standing calf raise': ['Deep stretch at the bottom for a second, then up as high as you can.', 2.5, 'https://www.youtube.com/watch?v=4HQ8Am9IuME'],
  'Seated calf raise': ['Pause at the bottom and the top. No bouncing.', 2.5, 'https://www.youtube.com/watch?v=--NKtIuvghI'],
  'Cable crunch': ['Kneel and curl your ribs towards your hips. Your hips stay still.', 2.5, 'https://www.youtube.com/watch?v=0KEP6A1deBE'],
  'Hanging knee raise': ['Curl your knees up and tuck your hips under. No swinging.', null, null],
  'Barbell row': ['Hinge to about 45 degrees with a flat back. Pull to your belly button without jerking.', 2.5, null],
  'Incline dumbbell press': ['Log one dumbbell. Bench at about 30 degrees. Lower to your upper chest.', 2, 'https://www.youtube.com/watch?v=QEY2z5LtB9Y'],
  'Incline chest press machine': ['Handles level with your upper chest, shoulders back.', 2.5, null],
  'Cable fly': ['Slight bend in the elbows. Hug the handles together and stretch wide on the way back.', 1.25, null],
  'Pec deck': ['Elbows just below shoulder height. Squeeze for a second.', 2.5, null],
  'Face pull': ['Rope at face height. Pull towards your forehead and finish with your knuckles pointing back.', 1.25, 'https://www.youtube.com/watch?v=0Po47vvj9g4'],
  'Reverse pec deck': ['Chest on the pad, arms long. Move from your shoulders, not your back.', 2.5, null],
  'Deadlift': ['Bar over mid-foot, back flat, arms long. Push the floor away and stand tall. Reset every rep.', 5, null],
  'Trap bar deadlift': ['Stand in the middle, chest up, push through your whole foot.', 5, null],
  'Barbell hip thrust': ['Upper back on the bench, chin tucked. Drive up until your body is flat and squeeze your glutes. Use a pad.', 5, 'https://www.youtube.com/watch?v=GHzDf35dl6w'],
  'Cable pull-through': ['Face away with the rope between your legs. Push your hips back, then snap them forward.', 2.5, null],
  'Plank': ['Elbows under shoulders, glutes tight, body in one line. Stop when your hips sag.', null, null],
  'Push-up': ['Hands just wider than shoulders, body in one line. Chest close to the floor.', null, 'https://www.youtube.com/watch?v=WDIpL0pjun0'],
  'Knee push-up': ['The easier version. Straight line from knees to head.', null, null],
  'Wall push-up': ['The gentlest version. Step your feet further from the wall to make it harder.', null, null],
  'Close-hand push-up': ['The harder version. Hands under your chest, elbows brushing your sides.', null, null],
  'Slow bodyweight squat': ['Three seconds down, pause for one, stand up.', null, 'https://www.youtube.com/watch?v=TjbAO5O5K80'],
  'Wall sit': ['Back flat on the wall, thighs close to level with the floor.', null, null],
  'Jump squat': ['The harder version. Land softly and reset each time.', null, null],
  'Pike push-up': ['Hips high in an upside-down V. Lower the top of your head towards the floor.', null, 'https://www.youtube.com/watch?v=vz6Ilp2z0aE'],
  'Plank to downward dog': ['The easier version. Push the floor away as your hips go up.', null, null],
  'Reverse lunge, each side': ['Step back and drop your knee straight down. Push through your front heel.', null, 'https://www.youtube.com/watch?v=94AXT7D3bKY'],
  'Split squat, each side': ['Feet stay planted. The easier one to balance; hold a wall if you need to.', null, null],
  'Lying W raise': ['Face down, arms in a W. Lift your chest and hands slightly and squeeze your shoulder blades.', null, 'https://www.youtube.com/watch?v=mP0LyrDSEbk'],
  'Reverse snow angel': ['Face down. Sweep your arms from your hips to overhead without touching the floor.', null, null],
  'Glute bridge': ['Heels close to your bum. Lift your hips and squeeze for two seconds.', null, 'https://www.youtube.com/watch?v=utizvrk0bQo'],
  'Single-leg glute bridge, each side': ['The harder version. Keep your hips level.', null, 'https://www.youtube.com/watch?v=18GVqjfHy-M'],
  'Fast march on the spot': ['Quiet feet, so good for upstairs flats. Pump your arms.', null, null],
  'High knees': ['The harder version. Stay on the balls of your feet.', null, null],
  'Dead bug, each side': ['Lower back pressed into the floor. Reach the opposite arm and leg away slowly.', null, 'https://www.youtube.com/watch?v=bxn9FBrt4-A'],
  'Bird dog, each side': ['On hands and knees, reach the opposite arm and leg out and hold for two seconds.', null, null],
  'Shadow boxing': ['Light feet, hands back to your chin after every punch.', null, 'https://www.youtube.com/watch?v=k48CA765UGU'],
  'Step jacks': ['A jumping jack without the jump. Step out one side at a time.', null, null],
  'Side plank, each side': ['Elbow under shoulder, hips high. Drop your bottom knee to make it easier. The timer covers one side, so run it for each.', null, null],
  'Mountain climbers': ['Hands under shoulders. Slow, controlled knees are fine.', null, 'https://www.youtube.com/watch?v=NjmU34zhXvA'],
  'Bear hold': ['On hands and toes with your knees just off the floor. Breathe.', null, null],
  'Cat-cow': ['On hands and knees, slowly round and arch your back with your breath.', null, 'https://www.youtube.com/watch?v=1Y0YjXS9sKI'],
  'Lunge and rotate, each side': ['Step into a long lunge, hand on the floor, and turn your other arm up to the ceiling.', null, 'https://www.youtube.com/watch?v=Ma2Mpin0Uow'],
  'Kneeling hip flexor stretch': ['One knee down. Tuck your hips under and lean forward gently. Swap sides halfway.', null, 'https://www.youtube.com/watch?v=iZ1eZBY4fwM'],
  'Lying hamstring stretch': ['On your back, hold behind your thigh and straighten that knee gently. Swap sides halfway.', null, null],
  'Figure-four glute stretch': ['On your back, ankle over the opposite knee, pull your leg in. Swap sides halfway.', null, null],
  'Open book, each side': ['On your side with knees bent. Open your top arm across to the floor behind you.', null, 'https://www.youtube.com/watch?v=5TdmVlQe64c'],
  'Wall slides': ['Back against a wall, slide your arms up and down in a W.', null, null],
  'Wall calf stretch': ['Hands on the wall, back heel down. Swap sides halfway.', null, null],
  "Child's pose": ['Knees wide, arms long, slow breaths into your back.', null, 'https://www.youtube.com/watch?v=dsFkxTsyxiM'],
};

export const EXERCISES = Object.fromEntries(Object.entries(NOTES).map(([name, [note, step, video]]) => [name, {
  note,
  step,
  video,
  weighted: step !== null,
  perSide: name.endsWith(', each side'),
  halfway: note.includes('Swap sides halfway'),
  perDumbbell: /\bLog (the weight of )?one dumbbell\b/.test(note),
}]));

const freeze = (o) => {
  Object.values(o).forEach((v) => { if (v && typeof v === 'object') freeze(v); });
  return Object.freeze(o);
};
freeze(WORKOUTS);
freeze(EXERCISES);

/** Details for an exercise, or null for a name that is no longer in the programme. */
export const exerciseInfo = (name) => (Object.hasOwn(EXERCISES, name) ? EXERCISES[name] : null);

export function videoUrl(name) {
  const video = exerciseInfo(name)?.video;
  if (video) return { url: video, search: false };
  const q = encodeURIComponent(`${String(name).replace(/, each side$/, '')} exercise how to`);
  return { url: `https://www.youtube.com/results?search_query=${q}`, search: true };
}

/* The library: what the picker offers, and sensible targets for each exercise */

/** Every exercise under the part of the body it mainly trains. */
export const AREAS = freeze({
  Chest: ['Barbell bench press', 'Dumbbell bench press', 'Chest press machine', 'Incline dumbbell press', 'Incline chest press machine', 'Cable fly', 'Pec deck',
    'Push-up', 'Knee push-up', 'Wall push-up'],
  Back: ['Barbell row', 'Seated cable row', 'Chest-supported row', 'One-arm dumbbell row, each side', 'Lat pulldown', 'Close-grip pulldown', 'Pull-up',
    'Lying W raise', 'Reverse snow angel'],
  Shoulders: ['Dumbbell shoulder press', 'Shoulder press machine', 'Dumbbell lateral raise', 'Cable lateral raise, each side', 'Face pull', 'Reverse pec deck',
    'Pike push-up', 'Plank to downward dog'],
  Arms: ['Dumbbell curl', 'Hammer curl', 'Cable curl', 'Triceps pushdown', 'Overhead cable triceps extension', 'Lying dumbbell triceps extension', 'Close-hand push-up'],
  Legs: ['Barbell back squat', 'Leg press', 'Goblet squat', 'Leg extension', 'Dumbbell split squat, each side', 'Standing calf raise', 'Seated calf raise',
    'Slow bodyweight squat', 'Wall sit', 'Jump squat', 'Reverse lunge, each side', 'Split squat, each side'],
  'Glutes and hamstrings': ['Deadlift', 'Trap bar deadlift', 'Romanian deadlift', 'Dumbbell Romanian deadlift', 'Barbell hip thrust', 'Cable pull-through',
    'Lying leg curl', 'Seated leg curl', 'Glute bridge', 'Single-leg glute bridge, each side'],
  Core: ['Plank', 'Side plank, each side', 'Cable crunch', 'Hanging knee raise', 'Dead bug, each side', 'Bird dog, each side', 'Bear hold'],
  Cardio: ['Fast march on the spot', 'High knees', 'Shadow boxing', 'Step jacks', 'Mountain climbers'],
  Mobility: ['Cat-cow', 'Lunge and rotate, each side', 'Kneeling hip flexor stretch', 'Lying hamstring stretch', 'Figure-four glute stretch',
    'Open book, each side', 'Wall slides', 'Wall calf stretch', "Child's pose"],
});

const DEFAULTS = {}, SWAPS = {}, KINDS = {};
for (const w of WORKOUTS) for (const e of w.exercises) {
  const names = [e, ...e.swaps].map((x) => x.name);
  for (const x of [e, ...e.swaps]) {
    const own = x === e;
    // The exercise's own slot decides its target and swaps. One that is only ever a swap borrows from its first slot.
    if (!DEFAULTS[x.name] || (own && !DEFAULTS[x.name].own)) {
      DEFAULTS[x.name] = { own, sets: e.sets, min: x.min, max: x.max, time: x.time, rest: e.rest };
      SWAPS[x.name] = names.filter((n) => n !== x.name);
    } else if (own) SWAPS[x.name] = [...new Set([...SWAPS[x.name], ...names.filter((n) => n !== x.name)])];
    (KINDS[x.name] ??= new Set()).add(w.kind);
  }
}
/** {sets, min, max, time, rest} for a library exercise. */
export const defaultsFor = (name) => {
  const { sets, min, max, time, rest } = DEFAULTS[name];
  return { sets, min, max, time, rest };
};
export const usedAt = (name, kind) => !!KINDS[name]?.has(kind);

// "push ups", "Push-Up" and "Pushup" are all the same exercise.
export const nameKey = (name) => String(name).toLowerCase().replace(/,?\s*\(?each side\)?\s*$/, '').replace(/[^\p{L}\p{N}]/gu, '').replace(/s$/, '');
const BY_KEY = new Map(Object.keys(EXERCISES).map((n) => [nameKey(n), n]));
/** The library's own spelling of a typed name, or null. */
export const libraryName = (typed) => BY_KEY.get(nameKey(typed)) ?? null;

/* Workouts, built in or the user's own */

export const FIRST_CUSTOM_ID = 100;
const OWN_STEP = 2.5;
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** One of the user's own workouts exactly as stored, or null. */
export const ownWorkout = (D, id) => (Number(id) >= FIRST_CUSTOM_ID && isObject(D?.custom) && Object.hasOwn(D.custom, id) && Array.isArray(D.custom[id]?.exercises) ? D.custom[id] : null);
export const isBuiltIn = (id) => /^\d$/.test(id) && Number(id) < WORKOUTS.length;

/** Swaps take the slot's target, unless they are measured differently or have a target of their own. */
const swapsFor = (e) => (SWAPS[e.name] ?? []).map((name) => {
  const { min, max, time } = !OVERRIDES[name] && DEFAULTS[name].time === e.time ? e : DEFAULTS[name];
  return { name, min, max, time };
});
/** The workout with this ID in one shape, or null. Works for retired versions too. */
export function workoutOf(D, id) {
  if (isBuiltIn(id)) return WORKOUTS[id];
  const w = ownWorkout(D, id);
  return w && { focus: '', warmup: '', ...w, id: Number(id), own: true, exercises: w.exercises.map((e) => ({ ...e, swaps: swapsFor(e) })) };
}
export const kindOf = (D, id) => (isBuiltIn(id) ? WORKOUTS[id].kind : ownWorkout(D, id)?.kind ?? null);
/** Built-in workouts, then the user's own in the order they were made. */
export const allWorkouts = (D, { archived = false } = {}) => [...WORKOUTS, ...Object.keys(isObject(D?.custom) ? D.custom : {})
  .map((id) => workoutOf(D, id)).filter((w) => w && (archived || !w.archived)).sort((a, b) => a.id - b.id)];

/** Details for an exercise the user added themselves, in the same shape as exerciseInfo. Null when not known. */
export const ownInfo = (e) => (typeof e?.weighted !== 'boolean' ? null : {
  note: '', step: e.weighted ? (e.step > 0 ? e.step : OWN_STEP) : null, video: null, weighted: e.weighted,
  perSide: e.name.endsWith(', each side'), halfway: false, perDumbbell: false, own: true,
});
/** exerciseInfo, falling back to the newest of the user's workouts that has this exercise. */
export function infoFor(D, name) {
  const known = exerciseInfo(name);
  if (known) return known;
  for (const w of allWorkouts(D, { archived: true }).slice(WORKOUTS.length).reverse()) {
    const info = ownInfo(w.exercises.find((e) => e.name === name));
    if (info) return info;
  }
  return null;
}
/** Which equipment to show for an exercise the user named themselves. */
export function ownGear(name, weighted) {
  if (/pull.?up|chin.?up|\bhang/i.test(name)) return 'bar';
  if (!weighted) return 'mat';
  if (/barbell|deadlift/i.test(name)) return 'barbell';
  return /cable|machine|pull.?down|push.?down|pec|leg (press|curl|extension)|smith/i.test(name) ? 'stack' : 'dumbbell';
}
