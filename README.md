# Bark for a Baddie Wiki

The wiki for the Roblox game Bark for a Baddie. Its page on Roblox is called Bark Crew.

## Change a page

Each page is a Markdown file in this folder, such as `raids.md`. Edit it on GitHub and save. The site rebuilds by itself.

- `_data/nav.yml`: the menu and the page list on the home page
- `_data/schedule.yml`: who is out each week. Add a line under `special` for every new line in the game's `Updates.luau`, or the wiki shows the normal order that week
- `_config.yml`: the game version and date shown at the bottom of every page
- `assets/wiki.js`: the bark button, the search and the baddie calculator. The calculator reads its numbers from the tables in `baddies.md`.
- `assets/img`: pictures

## See it on your own computer

```
gem install jekyll kramdown-parser-gfm webrick
jekyll serve
```
