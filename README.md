# shainsethi.github.io

Personal site of Shain Sethi. One hand-written `index.html`, no framework, no build step.

## The 3D world

`assets/world/world.js` draws one 3D scene behind the page. Each `[data-stop]` section in `index.html` owns a set in it, and the camera flies between them on scroll. The HTML holds all the content: the staircase reads its names, dates, results (`.stat`) and tools from the `.roles` list and the keyboard its keys from the `.tools` list. A section's text leaves with the camera and rises again when it lands. The floor is ripple lines in both themes (`pond`): they bend near the mouse, and a click or a landing sends rings through them. The navbar is a route: its cube follows the scroll and takes the section's colour. The steps in a section (`.how`) share its scroll evenly, and the set beside them acts out the current one. The 3D loads after the page itself. The approve key, the services and the trucks react to a pointer or a tap. In the hero, every block can be grabbed with a mouse and thrown (`toys()`). In Work, he kicks over the old tables, swings onto the gate, waves the new ones through and jumps on the approve key; cards thrown at the wall stick to it, the blue cube knocks them off, the approve key puts them back, and a full wall shows the pictures in `PICTURES`, 8 by 5 cards each. In Systems, the services can be thrown off their plate, the Terraform key puts back what is missing, and the "Go on call" button (`s.duty`) starts a round of restarting them before they fail; the best score stays in the browser. In Experience, the tools on a step jump when he lands and can be thrown. In Fleet, truck 118 (light theme) or the race car (dark theme) can be driven (`s.drive`), with a mouse and keyboard only. Shapes, shaders and pictures of the sets not seen yet go to the graphics card a few a frame (`warm`, `uploads`), so the first look at a set does not stutter. Without WebGL, or with data saver on, the page reads as plain sections.

`share.jpg` (1200 by 630) is the link preview: a screenshot of the hero. Take a new one when the hero changes.

In the light theme the sun rises on the way to Work and sets on the way to Stack; in the dark one the moon does the same. The moon is NASA's: `tools/moon/bake.mjs`.

Every section has its own pale (light) or deep (dark) colour in `LOOKS`: Work red, Systems teal, Fleet green, Experience pink, Stack violet, Start and Contact blue. The matching page and accent colours are in `world.css`. In Start and Work the world lies over the text (`html.is-over`), so he can sit on it: `s.words` says on which element and where. In Fleet the city is an island; while the reader drives, the picture fades out under the text (`s.veil`). In Experience the steps rise as he reaches them, at most one ahead of him.

`assets/vendor/three.min.js` is Three.js 0.188 bundled with esbuild from `tools/three-entry.js`, with only the exports `world.js` uses (`npm i three@0.188 esbuild`, then `esbuild tools/three-entry.js --bundle --minify --format=esm`). A new `T.something` needs a new bundle.

## Visitor count

[GoatCounter](https://shainsethi.goatcounter.com) counts visits, plus a few actions through `count()` in `index.html`: threw him, threw something, drove the truck, played the song, clicked email, opened the resume. Each action is sent once a visit; no names, no cookies.

The laptop on the first screen shows the number of visits, about an hour old. It asks `api/visits.mjs`, a small Vercel function, because Brave and ad blockers stop requests to GoatCounter itself (their visitors are not counted either). It needs "Allow adding visitor counts on your website" in the GoatCounter settings; without an answer the laptop only types code.

## The avatar

`assets/world/shain.glb` is Shain, after `img/shain.jpg`: varsity jacket, sneakers, scarf, and a round helmet that he takes off when he sits. His clothes take the colours of the section (`SUITS`, painted by the `DYE` shader). He swings from section to section on lines he throws with one hand after the other (`trip`, `ropes`), jumps when clicked and holds his headphones while the song plays. What he does in a section is the set's `s.act`: a list of places and how he gets to each one.

| Section | What he does |
| --- | --- |
| Start | sits on the headline beside a cloud with his words (`cloud`); on a phone he sits in the set, so the headline stays clear |
| Work | kicks the old tables, sits on the gate and waves tables through, jumps on the approve key |
| Systems | climbs the tower |
| Fleet | drives: `truck.glb` in the light theme, `car.glb` in the dark one, each loaded only when needed (`vehicle`) |
| Experience | climbs the steps |
| Stack | hops along the keys, or to the one you click |
| Contact | sits on the Email me key |

With a mouse he can be picked up by any part and thrown, and a thrown block knocks him over (`ragdoll()`): he goes limp, knocks things about, and after a moment goes back to what he was doing. A second click or tap in the middle of a jump makes him fall. A set tells him what he can land on (`s.ground`) and bounce off (`s.bump`). Dragging the floor, or a sideways swipe on a phone, turns the view all the way round (`orbit`); scrolling on turns it back. The page draws at most about 70 times a second, however fast the screen is. `figure()` in `world.js` loads him and moves his bones.

He is made by script in Blender 5.3. The head starts from the stylised head in Blender Studio's [Human Base Meshes](https://www.blender.org/download/demo-files/) (CC0); hair and clothes are sculpted in `build.py`, and `export.py` adds bones, baked shading and the blink. `car.py` and `truck.py` make the two vehicles:

```bash
blender -b --factory-startup -P tools/avatar/build.py -- human_base_meshes_bundle.blend out/
blender -b out/avatar.blend -P tools/avatar/export.py -- out/
npx gltfpack -i out/raw.glb -o assets/world/shain.glb -cc -kn -km -vp 14 -vn 10 -vt 12
blender -b --factory-startup -P tools/avatar/car.py -- out/     # writes rawcar.glb; truck.py writes rawtruck.glb
npx gltfpack -i out/rawcar.glb -o assets/world/car.glb -cc -kn -km -vp 13 -vn 9
```

## The song

`assets/audio/calm-waters.mp3` is "Calm Waters" by Purrple Cat, with a louder start and without the silence at both ends, [CC BY 4.0](https://purrplecat.itch.io/mellow-skies): the artist must be named, which happens here, in the play button's title and beside the `<audio>` tag. It loads and plays only when play is pressed in the navbar; the blocks beside it are the volume.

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

The same page is on Vercel at https://shain.prajanova.com, with `api/visits.mjs`, which the GitHub page asks too. `npm run deploy` sends it there; after a change in `api/`, do that before merging into `main`.

## To do

- Project screenshots: add `assets/oil-dashboard.png` and `assets/flowforge.png` (1280x800) and put an `<img>` back at the top of each project card.
