# Credits for the README's pictures

The screenshots in this folder are made by code: the tests in `tests/shots/` (the desktop app's in Electron), run by the `Screenshots` workflow on GitHub. Everything in them is one of the studies below, or made by those tests in the app.

## Studies

Every study is **by @emarpiee**, the developer of canvast: a selection of personal studies from past years, chosen for this showcase (not all of the artist's studies), shown here with the artist's permission. They are not under canvast's licence: all rights are reserved by the artist. Some are fan studies of real people or of characters; each says so below, and none is endorsed by or connected to the people or the owners of the characters. The files in `scripts/showcase/art/` are smaller copies (at most 900 px on their longest side) with no metadata; `scripts/showcase/art/art.json` holds the same list.

| Title | Year | Medium | About it | File |
| --- | --- | --- | --- | --- |
| Man in a bucket hat and goggles | 2024 | Digital colour study | A fan study of Johnny Depp; not endorsed by or connected to them | `colour-bucket_hat.jpg` |
| Old man in a cowboy hat | 2024 | Digital colour study | A personal study | `colour-cowboy.jpg` |
| Festive poro | 2024 | Digital painting | A fan study of the poro (a creature of League of Legends: Wild Rift), for its Paint Your Poro event; the character belongs to its owners, who don’t endorse this | `colour-festive_poro.jpg` |
| Figure sheet in yellow and magenta | 2025 | Digital sketch | A personal study | `colour-figure_sheet.jpg` |
| Sheet of heads in teal and red | 2025 | Digital sketch | A personal study | `colour-heads_sheet.jpg` |
| Portrait with a moustache | 2024 | Digital colour study | A fan study of Jurko Bohun; not endorsed by or connected to them | `colour-moustache_portrait.jpg` |
| Take me back to November | 2021 | Digital illustration (NFT art for Axie Infinity) | NFT art made for Axie Infinity, with two Axies on the bed; the characters belong to their owners, who don’t endorse this | `colour-november_room.jpg` |
| Two yellow pears | 2024 | Digital colour study | A personal study | `colour-yellow_pears.jpg` |
| Figure in a beanie, three views | 2026 | Digital sketch | A fan study of Austin Abrams (in Resident Evil); not endorsed by or connected to them | `grey-beanie_figures.jpg` |
| Bearded figure, blocked in | 2025 | Digital sketch | A personal study | `grey-bearded_figure.jpg` |
| Four heads | 2024 | Digital sketch | A personal study | `grey-four_heads.jpg` |
| Portrait in greys | 2024 | Digital painting | A fan study of Kit Harington; not endorsed by or connected to them | `grey-portrait.jpg` |
| Sphere on a cube | 2024 | Digital texture study | A personal study | `grey-sphere_on_cube.jpg` |
| Sphere, cube, cone and apple on cloth | 2024 | Digital texture study | A personal study | `grey-still_life_shapes.jpg` |
| Three pears | 2023 | Digital value study | A personal study | `grey-three_pears.jpg` |
| Two elders | 2024 | Digital sketch | A personal study | `grey-two_elders.jpg` |
| Man in a beanie, in the snow | 2023 | Drawn in Microsoft Paint | A personal study | `mspaint-beanie_smoker.jpg` |
| Horned figure in sunglasses | 2023 | Drawn in Microsoft Paint | A personal study | `mspaint-horned_figure.jpg` |
| Man in round sunglasses | 2023 | Drawn in Microsoft Paint | A personal study | `mspaint-sunglasses.jpg` |
| Fisherman sketch on a clipboard | 2024 | Pencil on paper | A personal study | `pencil-clipboard_sketch.jpg` |
| Curly-haired man in profile | 2022 | Pencil on toned paper | A personal study | `pencil-curly_profile.jpg` |
| Girl with an umbrella and a hand | 2022 | Pencil in a sketchbook | A fan study of Wednesday Addams and Thing (characters of The Addams Family); the character belongs to its owners, who don’t endorse this | `pencil-girl_with_umbrella.jpg` |
| Value study: bearded man | 2022 | Pencil on paper | A fan study of Oscar Isaac; not endorsed by or connected to them | `pencil-portrait_beard.jpg` |
| Value study: man resting his chin | 2022 | Pencil on paper | A fan study of Andrew Licout; not endorsed by or connected to them | `pencil-portrait_chin.jpg` |
| Value study: young man in a scarf | 2022 | Pencil on paper | A fan study of Timofei Rudenko; not endorsed by or connected to them | `pencil-portrait_scarf.jpg` |
| Pumpkin-head reaper, for Halloween | 2022 | Pencil in a sketchbook | A personal study | `pencil-pumpkin_reaper.jpg` |
| Man reading a book | 2022 | Pencil on paper | A personal study | `pencil-reader_with_book.jpg` |
| Standing figure in scribbled lines | 2023 | Pen lines on black | A personal study | `pencil-scribble_figure.jpg` |
| Two figures meeting, with a written title | 2022 | Pencil on toned paper | A fan study of Call Me by Your Name (the film's two characters and its title); the character belongs to its owners, who don’t endorse this | `pencil-two_figures_meeting.jpg` |
| Two heads on a sketch page | 2022 | Pencil on paper | A personal study | `pencil-two_heads.jpg` |

## Made by the scripts

| What | Where it comes from |
| --- | --- |
| Drawings, shapes, patterns, guides, lettered balloons, text and comic pages | Made by the tests through the app, as a person would |
| *Flowers and pets*, two sheets of flat vector motifs (flowers; cats, dogs, birds and fish) in the brush, fill and garland pictures and the animation | Made in canvast by @emarpiee (with Claude Code driving the app); kept in `scripts/showcase/canvases/flowers-and-pets.canvast` and imported by the shots (`tests/shots/patterns.ts`) |
| *Midnight walk*, the comic in the comic, balloon, cover, print and film pictures and the animation (its four panels and its cover) | Drawn as SVG by `tests/shots/comic-art.ts` and pasted into the app; no one's artwork. The studies are never used as comic panels |
| Notes, names, folders, tags and boards (study notes on a colour study of pears, a made-up picture book) | Written by the tests; facts about a study come from `art.json`; they describe no real person or project |
| The deep-zoom showcase | `showcase.canvast`, built by `scripts/showcase/build.mjs` |
| The PDF handout and the 3D vase in the viewer shots, the camera clip | Generated in code by `tests/shots/views.shot.ts` and `tests/shots/comic-art.ts` (the clip with ffmpeg, from the drawn cover) |
| The art files (`.ora`, `.kra`) and the smaller copy for *Similar pictures* | Made from the studies above |

## Fonts

| Font | Licence |
| --- | --- |
| Inter (the app's interface) | [SIL Open Font License 1.1](https://openfontlicense.org) |
| Comic Neue, Bangers, Caveat, Cormorant Garamond (lettering, titles, notes and labels in the pictures) | [SIL Open Font License 1.1](https://openfontlicense.org); licences in `scripts/showcase/fonts/` |
| Space Grotesk (in the font shots) | [SIL Open Font License 1.1](https://openfontlicense.org) |
