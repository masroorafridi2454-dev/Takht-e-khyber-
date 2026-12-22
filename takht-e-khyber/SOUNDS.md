# Sounds in TAKHT-E-KHYBER

## What you hear by default

The game makes all of its sounds itself (nothing to download, nothing to license):

| Action | Sound |
|---|---|
| Ordinary move (every piece) | a soft wooden set-down |
| Ordinary capture (including King Smash) | a slightly heavier double knock |
| Button, menu, selecting a piece | a very quiet tick |
| Invalid action | a low, gentle double tone |
| Lion's special formation attack (Diagonal spray) | a lion roar |
| Dog's special Diagonal spray (once, however many Pawns fall) | a wolf howl |
| Win | a short fanfare, then your voice recording if you added one, with "Khyber sta shwal" on screen |

**The Lion roar and wolf howl are generated stand-ins, not recordings of real animals.** They are shaped to
resemble a growl and a howl, but a real recording will sound much more convincing. `sound-previews/` has
WAV copies of every built-in sound so you can listen before deciding.

## Adding your own voice: "Khyber sta shwal"

**Quick way (this device only):** open the menu, Settings, Sound, **Choose your recording**, pick an MP3 or WAV
(up to 6 MB and 15 seconds), then press **Preview victory announcement**. It is kept in your browser. If this
browser cannot keep it after you close the page, the screen tells you. Choose a different file to replace it, or
**Remove my recording** to go back to the temporary fanfare.

**For every player (a game asset):** copy your file into `public/sounds/` (for example `khyber-sta-shwal.mp3`)
and put it in `public/sounds/manifest.json`:

    { "victoryVoice": "khyber-sta-shwal.mp3" }

Then redeploy. A recording chosen in Settings on a device wins over the project file on that device.

## Replacing the lion roar, wolf howl or any other sound

Put the file in `public/sounds/` and list it in `manifest.json` (names: `move`, `capture`, `ui`, `error`, `lion`,
`wolf`, `victory`, `victoryVoice`). Tips: use short MP3 files, under about 100 KB for the small sounds and under
300 KB for the roar and howl; trim silence at the start so the sound is instant; keep the loudness similar to
the built-in ones (the volume sliders can balance the rest).

**Licences:** only use recordings you made, or that are licensed for games. Sites that offer free sounds often
have different licences per file (public domain/CC0, attribution required, no commercial use). Read the licence
of each file before using it. I could not download or check licensed recordings from where I built this.

## Which abilities make the special sounds

In the game's rules the Dog's only special ability is **Diagonal spray**, and the Lion's special attack is the
same **Diagonal spray** on a formation of Pawns. Those two are wired to the howl and the roar (`SPECIAL_SOUNDS`
in `src/audio/events.ts`). Ordinary Lion moves (along a line or onto the second ring) and ordinary Dog steps
and captures use the normal sounds. To make a different ability roar, change that one list.

## Settings and behaviour

Master, game effects, interface, special ability and victory volumes, plus Mute, are in Settings > Sound and are
remembered. A speaker button in the top corner of every screen mutes everything at once. Sound starts after
your first tap (browsers require this). A sound is never played twice for one event, an invalid tap makes no
move sound, and if audio is unavailable the game carries on silently.
