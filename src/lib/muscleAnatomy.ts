import type { AnatomyViewId, MuscleRegionId } from './types';

/* ------------------------------------------------------------------------- */
/* NILGOON original anatomy model — hand-authored SVG paths                  */
/*                                                                           */
/* Coordinate space: 420 × 760, mirror axis x = 210. Each selectable region  */
/* is a real SVG path plus its mirrored counterpart, so both sides of a      */
/* paired muscle share one stable selection id. No external assets.          */
/* ------------------------------------------------------------------------- */

export const ANATOMY_CENTER_X = 210;
export const ANATOMY_VIEWBOX = '0 0 420 760';

export interface AnatomyPoint {
  x: number;
  y: number;
}

export interface MuscleShape {
  id: MuscleRegionId;
  /** Path for the left side (or one half of a midline region); mirrored automatically. */
  d: string;
  /** Optional decorative fibre lines inside the region (also mirrored). */
  detail?: string;
  /** Badge position on the left side; the mirror badge is placed automatically. */
  marker: AnatomyPoint;
}

export interface AnatomyView {
  id: AnatomyViewId;
  /** Non-interactive left-side body underlay paths, drawn mirrored. */
  pairedSilhouette: string[];
  /** Non-interactive centered body underlay paths (neck, torso, head). */
  centerSilhouette: string[];
  /** Decorative midline strokes (drawn above the underlay, below muscles). */
  centerDetails: string[];
  /** Decorative strokes drawn on the left side and mirrored. */
  mirrorDetails: string[];
  /** Selectable muscle regions in paint order. */
  muscles: MuscleShape[];
}

const TORSO =
  'M 188 104 C 178 108 164 112 148 118 C 151 134 150 150 143 167 C 139 184 137 204 143 224 C 149 246 158 264 162 286 C 164 304 162 322 157 340 C 153 354 151 365 153 376 C 158 386 170 392 185 390 L 204 398 L 216 398 L 235 390 C 250 392 262 386 267 376 C 269 365 267 354 263 340 C 258 322 256 304 258 286 C 262 264 271 246 277 224 C 283 204 281 184 277 167 C 270 150 269 134 272 118 C 256 112 242 108 232 104 C 226 106 220 108 210 108 C 200 108 194 106 188 104 Z';

const NECK =
  'M 190 76 C 194 88 194 100 187 111 L 233 111 C 226 100 226 88 230 76 Z';

const ARM =
  'M 136 122 C 121 126 108 141 104 159 C 101 174 106 187 113 197 C 108 213 100 235 94 254 C 88 280 79 314 70 343 C 65 357 58 369 53 382 C 50 394 57 404 66 403 C 75 402 79 390 80 379 C 83 365 87 353 91 343 C 98 318 107 287 116 260 C 126 240 135 218 143 198 C 151 182 155 160 151 143 C 148 131 143 123 136 122 Z';

const LEG =
  'M 153 362 C 142 380 134 409 129 440 C 124 470 124 496 132 520 C 128 541 119 564 119 590 C 120 614 134 636 148 656 C 151 668 148 688 140 700 C 136 707 141 714 152 714 L 180 714 C 188 712 187 703 181 696 C 176 688 177 674 179 660 C 183 638 188 615 185 592 C 182 568 178 543 178 520 C 183 502 188 479 190 455 C 194 428 198 406 204 397 L 196 380 C 180 372 164 365 153 362 Z';

const HEAD_FRONT =
  'M 186 42 C 185 21 197 10 210 10 C 223 10 235 21 234 42 C 234 61 226 78 210 84 C 194 78 186 61 186 42 Z';
const HAIR_FRONT =
  'M 186 41 C 186 19 198 9 210 9 C 222 9 234 19 234 41 C 226 29 198 29 186 41 Z';
const HEAD_BACK =
  'M 186 42 C 185 21 197 10 210 10 C 223 10 235 21 234 42 C 234 61 226 78 210 84 C 194 78 186 61 186 42 Z';
const HAIR_BACK =
  'M 185 42 C 184 17 196 7 210 7 C 224 7 236 17 235 42 C 233 59 227 72 220 80 C 214 73 206 73 200 80 C 193 72 187 59 185 42 Z';

const FOREARM_D =
  'M 96 259 C 88 279 79 310 70 341 C 67 351 72 356 79 351 C 89 326 100 296 110 264 C 112 257 103 252 96 259 Z';

const CALF_MEDIAL_BACK =
  'M 170 533 C 180 540 186 558 185 580 C 184 598 179 612 170 619 C 164 608 162 587 163 566 C 164 550 166 540 170 533 Z';
const CALF_LATERAL_BACK =
  'M 146 532 C 133 540 125 558 125 580 C 126 599 134 613 145 619 C 152 607 155 585 154 565 C 153 550 151 539 146 532 Z';
const CALF_SOLEUS_BACK =
  'M 150 602 C 155 621 156 643 153 654 L 167 658 C 172 640 172 619 167 603 C 161 612 156 611 150 602 Z';

const COMMON_MIRROR_DETAILS = [
  'M 186 44 C 180 42 179 55 187 58',
  'M 55 386 C 58 393 61 399 65 402 M 64 382 C 67 391 70 397 74 400 M 72 380 C 74 387 77 393 79 396',
];

const FRONT: AnatomyView = {
  id: 'front',
  pairedSilhouette: [ARM, LEG],
  centerSilhouette: [NECK, TORSO, HEAD_FRONT, HAIR_FRONT],
  centerDetails: [
    'M 210 133 L 210 232',
    'M 210 239 L 210 350',
    'M 210 307 C 213 307 214 310 212 312 C 210 314 207 312 207 310 C 207 308 208 307 210 307',
    'M 204 84 C 206 94 207 102 206 110 M 216 84 C 214 94 213 102 214 110',
  ],
  mirrorDetails: [
    ...COMMON_MIRROR_DETAILS,
    'M 203 130 C 192 127 177 126 164 130',
    'M 178 238 C 170 243 166 248 164 254',
    'M 180 250 C 173 255 169 259 167 265',
    'M 151 519 C 155 516 160 516 164 518 M 166 519 C 162 516 158 516 155 517',
    'M 156 524 C 155 532 154 540 154 548',
    'M 204 397 C 198 392 190 386 180 382',
    'M 157 599 C 157 613 159 628 161 640',
  ],
  muscles: [
    /* calves — deep soleus first, then the two superficial heads */
    {
      id: 'calves_soleus',
      d: 'M 148 598 C 153 614 155 635 151 652 L 166 656 C 171 638 171 618 166 600 C 161 609 154 608 148 598 Z',
      detail: 'M 158 612 C 160 626 160 640 158 650',
      marker: { x: 158, y: 628 },
    },
    {
      id: 'calves_gastrocnemius_lateral',
      d: 'M 143 531 C 132 539 124 557 121 579 C 121 598 127 612 138 619 C 145 606 149 583 149 561 C 149 547 147 538 143 531 Z',
      detail: 'M 137 544 C 131 565 130 589 135 607',
      marker: { x: 135, y: 578 },
    },
    {
      id: 'calves_gastrocnemius_medial',
      d: 'M 169 533 C 180 540 186 556 185 578 C 184 598 178 612 168 619 C 163 606 161 585 162 564 C 163 549 165 540 169 533 Z',
      detail: 'M 173 546 C 178 565 178 588 173 605',
      marker: { x: 176, y: 577 },
    },
    /* thighs */
    {
      id: 'quadriceps_vastus_lateralis',
      d: 'M 166 364 C 150 360 138 374 131 398 C 125 425 124 454 130 480 C 135 500 144 512 155 513 L 161 494 C 159 470 158 442 161 416 C 162 398 165 380 169 374 Z',
      detail: 'M 150 374 C 140 405 136 448 140 486 C 142 498 147 505 152 507',
      marker: { x: 145, y: 438 },
    },
    {
      id: 'quadriceps_rectus_femoris',
      d: 'M 168 375 C 158 386 153 407 151 432 C 149 458 150 486 157 512 L 170 512 C 175 488 176 460 176 434 C 176 410 173 389 168 375 Z',
      detail: 'M 165 388 C 160 418 159 452 162 488',
      marker: { x: 163, y: 440 },
    },
    {
      id: 'quadriceps_vastus_medialis',
      d: 'M 177 454 C 182 462 186 474 187 488 C 187 503 183 514 174 520 C 168 520 164 517 161 512 C 164 500 167 488 170 476 C 172 466 174 459 177 454 Z',
      detail: 'M 180 466 C 174 482 169 499 166 512',
      marker: { x: 175, y: 488 },
    },
    {
      id: 'adductors',
      d: 'M 203 393 C 190 397 182 411 180 430 C 179 442 180 453 183 461 L 187 446 C 189 432 195 418 202 404 Z',
      detail: 'M 198 401 C 190 414 185 430 184 448',
      marker: { x: 191, y: 424 },
    },
    /* core */
    {
      id: 'external_obliques',
      d: 'M 181 240 C 172 246 165 253 162 269 C 160 288 161 312 167 333 C 171 339 178 339 183 334 C 182 314 184 294 185 274 L 185 244 Z',
      detail: 'M 176 254 C 170 278 170 308 176 328',
      marker: { x: 172, y: 290 },
    },
    {
      id: 'rectus_abdominis_lower',
      d: 'M 188 293 C 185 312 186 332 194 345 L 204 345 L 204 294 Z',
      detail: 'M 189 312 C 193 313 198 313 203 313 M 192 330 C 195 331 198 331 202 331',
      marker: { x: 195, y: 319 },
    },
    {
      id: 'rectus_abdominis_upper',
      d: 'M 188 240 C 185 251 184 273 190 288 L 204 290 L 204 241 Z',
      detail: 'M 190 258 C 194 259 198 259 203 259 M 189 274 C 193 275 198 275 203 275',
      marker: { x: 195, y: 264 },
    },
    /* chest */
    {
      id: 'pec_sternocostal',
      d: 'M 203 170 C 183 166 163 159 154 156 C 147 167 143 184 145 199 C 148 214 163 226 181 233 C 189 236 197 237 203 235 Z',
      detail: 'M 155 176 C 168 186 185 193 201 196 M 152 194 C 167 205 185 212 200 214',
      marker: { x: 172, y: 198 },
    },
    {
      id: 'pec_clavicular',
      d: 'M 203 134 C 193 131 177 131 163 134 C 156 136 152 142 154 148 C 166 156 184 162 203 166 Z',
      detail: 'M 160 142 C 174 140 188 142 200 146',
      marker: { x: 181, y: 148 },
    },
    /* arms */
    {
      id: 'biceps_brachii',
      d: 'M 132 184 C 121 194 110 214 103 238 C 100 249 104 259 113 258 C 120 245 128 225 134 203 C 138 189 138 179 132 184 Z',
      detail: 'M 128 190 C 119 207 112 228 109 250',
      marker: { x: 117, y: 224 },
    },
    {
      id: 'forearms',
      d: FOREARM_D,
      detail: 'M 101 263 C 94 288 84 320 75 347',
      marker: { x: 90, y: 305 },
    },
    /* shoulders */
    {
      id: 'deltoid_anterior',
      d: 'M 148 121 C 138 122 131 131 128 146 C 125 160 127 174 134 186 C 142 182 149 170 152 153 C 155 139 153 127 148 121 Z',
      detail: 'M 143 128 C 136 141 134 158 139 174',
      marker: { x: 140, y: 153 },
    },
    {
      id: 'deltoid_lateral',
      d: 'M 137 120 C 124 124 113 139 107 158 C 104 170 108 181 119 185 C 122 172 125 160 128 147 C 131 135 135 126 139 121 Z',
      detail: 'M 130 126 C 121 138 116 154 118 173',
      marker: { x: 117, y: 152 },
    },
  ],
};

const BACK: AnatomyView = {
  id: 'back',
  pairedSilhouette: [ARM, LEG],
  centerSilhouette: [NECK, TORSO, HEAD_BACK, HAIR_BACK],
  centerDetails: [
    'M 210 84 C 209 96 210 104 210 116',
    'M 210 118 L 210 352',
    'M 200 352 L 203 352 M 217 352 L 220 352',
  ],
  mirrorDetails: [
    ...COMMON_MIRROR_DETAILS,
    'M 176 153 C 164 163 160 181 169 199',
    'M 148 185 C 158 201 170 211 184 215',
    'M 158 409 C 170 416 186 416 199 408',
    'M 143 520 C 151 517 161 518 169 521',
    'M 162 646 C 163 660 164 672 166 684',
  ],
  muscles: [
    /* calves */
    {
      id: 'calves_soleus',
      d: CALF_SOLEUS_BACK,
      detail: 'M 159 616 C 161 629 161 642 159 652',
      marker: { x: 159, y: 631 },
    },
    {
      id: 'calves_gastrocnemius_lateral',
      d: CALF_LATERAL_BACK,
      detail: 'M 143 544 C 136 562 136 588 142 606',
      marker: { x: 139, y: 578 },
    },
    {
      id: 'calves_gastrocnemius_medial',
      d: CALF_MEDIAL_BACK,
      detail: 'M 173 545 C 178 563 178 588 173 605',
      marker: { x: 175, y: 578 },
    },
    /* hamstrings */
    {
      id: 'hamstrings_biceps_femoris',
      d: 'M 153 413 C 139 424 130 450 128 478 C 127 498 134 517 148 527 C 155 522 160 511 160 495 C 160 470 162 446 168 424 C 166 411 159 409 153 413 Z',
      detail: 'M 153 421 C 143 445 138 476 141 503 C 143 512 147 519 151 523',
      marker: { x: 143, y: 468 },
    },
    {
      id: 'hamstrings_medial',
      d: 'M 200 415 C 188 410 176 415 170 428 C 165 449 164 478 165 506 C 168 519 176 528 187 526 C 197 508 202 480 203 452 C 204 435 203 422 200 415 Z',
      detail: 'M 195 422 C 186 439 179 465 176 497 C 175 509 178 518 184 522',
      marker: { x: 186, y: 469 },
    },
    /* glutes */
    {
      id: 'gluteus_maximus',
      d: 'M 203 355 C 190 348 169 350 156 364 C 146 378 148 397 159 410 C 171 418 190 417 202 405 C 206 391 207 372 203 355 Z',
      detail: 'M 196 361 C 179 358 163 369 159 387 C 157 397 162 406 172 410 M 183 368 C 174 385 175 399 188 410',
      marker: { x: 176, y: 385 },
    },
    /* back */
    {
      id: 'latissimus_dorsi',
      d: 'M 149 183 C 143 200 141 228 146 256 C 151 284 162 306 177 320 C 185 306 188 286 189 264 C 190 238 185 209 174 194 C 166 185 157 181 149 183 Z',
      detail: 'M 147 209 C 151 238 159 270 174 303 M 166 193 C 175 221 178 253 175 287',
      marker: { x: 164, y: 246 },
    },
    {
      id: 'erector_spinae',
      d: 'M 187 254 C 184 276 185 300 188 320 C 191 334 196 343 203 349 L 203 255 Z',
      detail: 'M 195 262 C 193 284 194 310 199 334',
      marker: { x: 196, y: 302 },
    },
    {
      id: 'rhomboids',
      d: 'M 162 152 C 153 159 148 171 151 184 C 155 197 166 203 178 204 C 179 188 174 168 167 153 Z',
      detail: 'M 164 162 C 158 173 159 186 166 196',
      marker: { x: 164, y: 181 },
    },
    {
      id: 'trapezius_lower',
      d: 'M 203 197 C 190 195 178 199 172 211 C 174 227 184 242 200 253 L 203 254 Z',
      detail: 'M 193 207 C 187 219 190 234 199 244',
      marker: { x: 187, y: 223 },
    },
    {
      id: 'trapezius_middle',
      d: 'M 203 140 C 192 142 182 145 174 150 C 176 168 185 183 197 190 L 203 193 Z',
      detail: 'M 192 152 C 185 164 185 176 192 186',
      marker: { x: 189, y: 166 },
    },
    {
      id: 'trapezius_upper',
      d: 'M 203 94 C 194 97 178 105 151 118 C 146 125 151 138 163 145 C 178 150 193 146 203 137 Z',
      detail: 'M 190 104 C 178 116 167 126 156 132',
      marker: { x: 177, y: 123 },
    },
    /* arms */
    {
      id: 'triceps_brachii_long',
      d: 'M 143 180 C 134 186 124 206 116 230 C 112 244 113 258 120 260 C 126 252 133 236 139 218 C 145 204 150 187 143 180 Z',
      detail: 'M 139 189 C 130 207 123 230 120 252',
      marker: { x: 130, y: 224 },
    },
    {
      id: 'triceps_brachii_lateral',
      d: 'M 134 177 C 119 185 107 207 99 232 C 95 246 99 259 108 261 C 114 246 121 228 128 208 C 134 195 139 182 134 177 Z',
      detail: 'M 129 187 C 119 205 110 228 104 250',
      marker: { x: 115, y: 224 },
    },
    {
      id: 'forearms',
      d: FOREARM_D,
      detail: 'M 102 262 C 95 287 84 320 75 347',
      marker: { x: 90, y: 305 },
    },
    {
      id: 'deltoid_posterior',
      d: 'M 146 121 C 132 122 118 136 110 158 C 106 170 110 183 120 190 C 129 187 140 176 146 160 C 152 146 153 131 146 121 Z',
      detail: 'M 141 129 C 131 145 125 162 127 179',
      marker: { x: 131, y: 154 },
    },
  ],
};

export const ANATOMY_VIEWS: Record<AnatomyViewId, AnatomyView> = { front: FRONT, back: BACK };
