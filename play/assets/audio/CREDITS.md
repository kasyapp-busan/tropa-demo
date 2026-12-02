# Audio credits — all CC0 / Public Domain, real human recordings (no AI audio)

## Classical Music (Musopen via Wikimedia Commons, CC0 / Public Domain)
| File | Piece | Composer / Performer | License | Source |
|---|---|---|---|---|
| music/menu.mp3 | Gymnopédie No. 1 (Lent et douloureux) | Erik Satie — Robin Alciatore (piano) | Public Domain | https://commons.wikimedia.org/wiki/File:Erik_Satie_-_gymnopedies_-_la_1_ere._lent_et_douloureux.ogg |
| music/trail.mp3 | Má vlast: Vltava (The Moldau), main theme | Bedřich Smetana — Musopen Symphony Orchestra | CC0 | https://commons.wikimedia.org/wiki/File:Smetana,_M%C3%A1_vlast_-_Vltava_-_The_Moldau.ogg |
| music/heights.mp3 | Peer Gynt: In the Hall of the Mountain King | Edvard Grieg — Musopen Symphony Orchestra | Public Domain | https://commons.wikimedia.org/wiki/File:Musopen_-_In_the_Hall_Of_The_Mountain_King.ogg |

## Sound effects (Kenney, www.kenney.nl, CC0)
| Files | Pack (release) | Original files |
|---|---|---|
| sfx/step_snow_*, step_rock_*, ladder_*, bump_*, hit_*, shield, thud, camp | Impact Sounds (2019) | footstep_snow/concrete, impactMetal_light, impactSoft_medium, impactPunch_medium, impactGlass_light, impactSoft_heavy, impactBell_heavy |
| sfx/token_*, tea, ui, unlock | Interface Sounds (2020) | glass_001–003, confirmation_002, select_001, confirmation_004 |
| sfx/litter_* | RPG Audio (2014) | cloth1–4 |
| sfx/summit, egg, record | Music Jingles (2014) | jingles_STEEL07, jingles_PIZZI07, jingles_PIZZI03 |

Converted to MP3 (SFX mono 96 kbps; music stereo 112 kbps, warm treble roll-off, loudness-normalised to −19 LUFS) so every iPhone/iPad Safari plays them smoothly.
Avalanche rumble, splash, lammergeier cry, dog bark and warm yak bells are synthesised in code (`src/audio.js`) with a 2.6 kHz warm low-pass filter on the SFX bus.
