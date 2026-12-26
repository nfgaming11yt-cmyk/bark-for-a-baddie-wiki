# Bark to Steal Baddies Wiki

The wiki for the Roblox game Bark to Steal Baddies.

## Change a guide

Each guide is a Markdown file in this folder, such as `raids.md`. Edit it on GitHub and save. The site rebuilds by itself in about a minute.

## The baddies

- `_data/baddies.json`: every baddie, her group, color, text and money
- `_data/cities.json`: the cities of the World Tour and their money
- `_baddies/`: one small file per baddie, which makes her page
- `_layouts/baddie.html`: what a baddie's page looks like
- `assets/models/`: the 3D model of every type, taken from the game, and the list of colors. A named baddie uses the model of her type in her own two colors.
- `assets/img/baddies/`: pictures of her in every look
- `_src/viewer.js`: draws the models. The built file is `assets/viewer.js`.

## Every week

- `_data/schedule.yml`: who is out each week. Add a line under `special` for every new line in the game's `Updates.luau`, or the wiki shows the normal order that week. A new baddie also needs a model, pictures and an entry in the files above.
- `_config.yml`: the game version and date shown at the bottom of every page
