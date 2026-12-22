# shainsethi.github.io

Personal site of Shain Sethi. One hand-written `index.html`, no framework, no build step.

## The 3D world

`assets/world/world.js` draws one 3D scene behind the page. Each `[data-stop]` section in `index.html` owns a set in it, and the camera flies between them on scroll. The HTML holds all the content: the staircase reads its names, dates and tools from the `.roles` list and the keyboard its keys from the `.tools` list. A section's text leaves with the camera and rises again when it lands; the floor is a field of keycaps (`keys`) that light up around the travelling cube, sink under the mouse and pass on a wave when clicked. The navbar is a route: its cube follows the scroll. The steps in a section (`.how`) share its scroll evenly, and the set beside them acts out the current one. The 3D loads after the page itself. The approve key, the services and the trucks react to a pointer or a tap. In the hero, every block can be grabbed with a mouse and thrown (`toys()`). In Work, the travelling cube crashes into the stacks of tables; cards thrown at the wall stick to it, the cube knocks them off, the approve key puts them back, and a full wall shows the pictures in `PICTURES`, 8 by 5 cards each. In Fleet, truck 118 can be driven (`s.drive`), with a mouse and keyboard only. Without WebGL, or with data saver on, the page reads as plain sections.

`share.jpg` (1200 by 630) is the link preview: a screenshot of the hero. Take a new one when the hero changes.

`assets/vendor/three.min.js` is Three.js 0.188 bundled with esbuild, with only the exports `world.js` uses. A new `T.something` needs a new bundle.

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
