// Drawing coordinates describe each pose in the same side or front view.
// The darker limb sits behind the body. The final path shows equipment.
const exercises = {
  switches: ['Seated 90/90 switches', '10 reps per side', 'Sit tall with bent knees and feet apart. Rotate both knees together, alternating sides.', 0, [52,18,'M54 55L77 59 68 72','M51 28L53 55 26 65 48 72 M51 32L42 48 32 52']],
  front: ['Front-leg 90/90 stretch', '20s push · 5s contraction · 15–20s stretch per side', 'Fold from the hips over your front shin. Press gently, then relax into the stretch and switch sides.', 20, [66,28,'M47 61L77 64 70 74','M61 37L46 61 26 70 54 72 M60 39L65 54 76 62']],
  lifts: ['90/90 rear-foot lifts', '3–5 reps per side · hold 2s', 'Keep the rear knee grounded and lift the back foot slightly. Lower with control.', 2, [50,18,'M50 57L75 65 83 51','M50 28L50 57 26 67 50 72 M50 32L39 48 34 64']],
  blaster: ['Blaster kneeling lunge', '30s per side', 'Step one foot outside your hand. Rest the opposite knee down and ease your hips forward.', 30, [74,28,'M47 51L34 70 15 70','M67 37L47 51 72 48 79 71 88 71 M66 39L62 69']],
  calf: ['Straight-knee calf stretch', '30s per side', 'Lean into a wall. Keep your rear knee straight and the heel down.', 30, [68,17,'M51 45L66 53 64 70 75 70','M62 26L51 45 29 70 39 70 M63 28L79 35 90 25','M92 9V73']],
  soleus: ['Bent-knee calf stretch', '30s per side', 'Bring the back foot closer. Bend both knees while keeping the rear heel grounded.', 30, [67,22,'M52 48L69 55 63 71 73 71','M62 31L52 48 48 57 34 71 45 71 M63 32L76 39 90 31','M92 10V73']],
  squat: ['Supported deep squat', '2 × 30s', 'Hold a sturdy support in front. Keep both heels down and use as much support as you need to balance.', 30, [57,28,'M44 59L60 51 52 71 62 71','M54 37L44 59 67 52 59 71 70 71 M54 39L63 45 83 37','M84 18V72']],
  chest: ['Doorway chest stretch', '30s per side', 'Rest one forearm on the doorframe with the elbow bent. Step gently through, then switch arms.', 30, [50,19,'M49 52L42 72','M50 29L49 52 59 72 M51 31L70 32 70 14 M47 33L40 43','M75 8V73']],
  lat: ['Counter lat stretch', '30s', 'Place both hands on a steady counter. Step back and hinge, letting your chest lower between your arms.', 30, [64,38,'M36 45L37 71','M58 42L36 45 29 71 39 71 M58 42L75 39 90 38','M82 41H99 M86 41V73']],
  hang: ['Dead hangs', '2 × 15–20s', 'Grip a secure bar with both hands. Let your legs hang beneath you and step down between holds.', 20, [50,27,'M49 54L45 72','M50 37L50 54 55 72 M49 38L38 27 36 11 M52 38L61 27 65 11','M25 9H78']],
  butterfly: ['Butterfly stretch', '20–30s', 'Sit tall with your soles together. Let your knees open and fold slightly from your hips.', 30, [50,18,'M50 55L73 59 50 71','M50 28V55L27 59 50 71 M49 33L40 48 49 65 M52 33L60 48 52 65']],
  figure: ['Figure-four stretch', '30s per side', 'Lie on your back. Cross one ankle over the opposite thigh and draw the supporting leg toward you.', 30, [20,64,'M53 69L67 46 83 53','M29 67L53 69 72 51 58 44 M34 65L50 55 62 55']],
  quad: ['Standing quad stretch', '30s per side', 'Hold a support and bring one heel toward your glute. Keep the knees close together.', 30, [52,14,'M51 46L48 70 58 70','M52 24L51 46 60 61 68 43 M54 29L67 38 68 44 M49 29L34 38 25 34','M23 23V73']],
  ham: ['Lying towel hamstring PNF', '5s press · 15–20s stretch per side', 'Loop a towel around one foot and raise the leg. Press into the towel, relax, then draw the leg closer.', 20, [19,63,'M49 69L86 70','M29 67L49 69 59 44 64 20 M33 65L43 53 48 49','M47 50L65 17 69 21 49 53']],
  march: ['Seated resisted marches', '5 reps per side · hold 3s', 'Sit upright. Lift one knee into your hand and resist for three seconds. Alternate sides.', 3, [50,15,'M51 49L70 50 70 71','M50 25L51 49 68 39 77 56 M52 29L60 34 67 38','M32 52H55 M34 52V72']]
};
export const days = [
  {name:'Squat Focus', moves:['switches','front','lifts','blaster','calf','soleus','squat']},
  {name:'Upper Focus', moves:['chest','lat','hang']},
  {name:'Flexibility Focus', moves:['butterfly','figure','quad','ham','march','squat']}
];
export function exercise(day, id) {
  const [name, target, cue, seconds, pose] = exercises[id];
  return {name, target: day === 2 && id === 'squat' ? '1 × 30s' : target, cue, seconds, pose};
}
export function drawing({name, pose}) {
  const [x,y,far,near,equipment=''] = pose;
  return `<svg class="pose" viewBox="0 0 100 84" role="img" aria-label="${name} position"><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M12 75H90 ${equipment}" stroke="#78837d" stroke-width="2"/><path d="${far}" stroke="#75827c" stroke-width="5"/><path d="${near}" stroke="currentColor" stroke-width="5"/></g><circle cx="${x}" cy="${y}" r="6" fill="currentColor"/></svg>`;
}
