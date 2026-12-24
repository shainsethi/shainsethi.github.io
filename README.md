# shainsethi.github.io

Personal site of Shain Sethi. One hand-written `index.html`, no framework, no build step.

## The 3D world

`assets/world/world.js` draws one 3D scene behind the page. Each `[data-stop]` section in `index.html` owns a set in it, and the camera flies between them on scroll. The HTML holds all the content: the staircase reads its names, dates, results (`.stat`) and tools from the `.roles` list and the keyboard its keys from the `.tools` list. A section's text leaves with the camera and rises again when it lands; the floor is a field of keycaps (`keys`) that light up around Shain, sink under the mouse and pass on a wave when clicked. The navbar is a route: its cube follows the scroll. The steps in a section (`.how`) share its scroll evenly, and the set beside them acts out the current one. The 3D loads after the page itself. The approve key, the services and the trucks react to a pointer or a tap. In the hero, every block can be grabbed with a mouse and thrown (`toys()`). In Work, he crashes into the stacks of tables; cards thrown at the wall stick to it, the blue cube knocks them off, the approve key puts them back, and a full wall shows the pictures in `PICTURES`, 8 by 5 cards each. In Systems, the services can be thrown off their plate, the Terraform key puts back what is missing, and the "Go on call" button (`s.duty`) starts a round of restarting them before they fail; the best score stays in the browser. In Experience, the tools on a step jump when he lands and can be thrown. In Fleet, truck 118 can be driven (`s.drive`), with a mouse and keyboard only. Without WebGL, or with data saver on, the page reads as plain sections.

`share.jpg` (1200 by 630) is the link preview: a screenshot of the hero. Take a new one when the hero changes.

Start, Work and the ride between them have the clean look: a set named in `LOOKS` has its own palette, its floor is the page itself with soft shadows on it (`ground`), and keys rise only under the board. In the dark theme the keys stay and light shines up between them. The world lies over the text there (`html.is-over`), so he can sit on it: `s.words` says on which element and where. If the next section has another colour, it spreads from under the board (`spill`). Text colours of such a section are in `world.css`. The other sections still have the first look; add a set's name to `LOOKS` to switch it.

`assets/vendor/three.min.js` is Three.js 0.188 bundled with esbuild from `tools/three-entry.js`, with only the exports `world.js` uses (`npm i three@0.188 esbuild`, then `esbuild tools/three-entry.js --bundle --minify --format=esm`). A new `T.something` needs a new bundle.

## The avatar

`assets/world/shain.glb` is Shain on a skateboard, after `img/shain.jpg`: he rides from section to section (`trip`, with the board's stops in `ROADS`), jumps when clicked and holds his headphones while the song plays. In a section he is on foot, and what he does there is the set's `s.act`: a list of places, how he gets to each one (a level way he walks, a ledge he pulls himself up, anything else he jumps) and what becomes of the board.

| Section | On foot | The board |
| --- | --- | --- |
| Hero | sits on the headline beside a cloud with his words (`cloud`). On a phone he sits in the set instead, so the headline stays clear | waits below |
| Work | crashes into the tables, walks through the gate and jumps onto the 40 of the text; on a phone he climbs the gate | rolls away without him |
| Systems | climbs the tower | a floor key throws it into the sky |
| Fleet | surfs on the roof of truck 118, also while the reader drives it | in the truck |
| Experience | climbs the steps; at the top a glider (`glider()`) picks him up | on the way there it does a random trick (`TRICKS`), then on his back |
| Stack | drops onto the keys, hops along them or to the one you click | on the last key |
| Contact | sits on the Email me key, with a second cloud | waits below |

With a mouse he can be picked up by any part and thrown, and a thrown block knocks him over (`ragdoll()`): he goes limp, knocks things about, and after a moment goes back to what he was doing. A second click or tap in the middle of a jump makes him fall. A set tells him what he can land on (`s.ground`) and bounce off (`s.bump`). Dragging the floor, or a sideways swipe on a phone, turns the view all the way round (`orbit`); scrolling on turns it back. The page draws at most about 70 times a second, however fast the screen is. `figure()` in `world.js` loads him and moves his bones.

He is made by script in Blender 5.3. The head starts from the stylised head in Blender Studio's [Human Base Meshes](https://www.blender.org/download/demo-files/) (CC0); hair, clothes and board are sculpted in `build.py`, and `export.py` adds bones, baked shading and the blink:

```bash
blender -b --factory-startup -P tools/avatar/build.py -- human_base_meshes_bundle.blend out/
blender -b out/avatar.blend -P tools/avatar/export.py -- out/
npx gltfpack -i out/raw.glb -o assets/world/shain.glb -cc -kn -km -vp 14 -vn 10 -vt 12
```

## The song

`assets/audio/chill-lofi.mp3` is "Chill lofi inspired" by omfgdude, loop edit by qubodup, [CC0](https://opengameart.org/content/chill-lofi-inspired-loop-edit). It loads and plays only when play is pressed in the navbar; the blocks beside it are the volume.

## Deploy (GitHub Pages)

1. On GitHub, signed in as **shainsethi**, create a public repo named exactly `shainsethi.github.io`.
2. From this folder:
   ```bash
   git init -b main
   git add .
   git commit -m "New portfolio"
   git remote add origin https://github.com/shainsethi/shainsethi.github.io.git
   git push -u origin main
   ```
3. Repo Settings > Pages: Source "Deploy from a branch", branch `main`, folder `/ (root)`.
4. Live in a minute or two at https://shainsethi.github.io/

## To do

- Project screenshots: add `assets/oil-dashboard.png` and `assets/flowforge.png` (1280x800) and put an `<img>` back at the top of each project card.
