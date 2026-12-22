Optional recordings for TAKHT-E-KHYBER. The game works without any file here: it makes its own sounds.

To use a real recording, copy the audio file into this folder and add a line to manifest.json, for example:

{
  "lion": "lion-roar.mp3",
  "wolf": "wolf-howl.mp3",
  "victoryVoice": "khyber-sta-shwal.mp3"
}

Names you can use: move, capture, ui, error, lion, wolf, victory (the fanfare) and victoryVoice (the spoken phrase).
File names may only contain letters, numbers, dots, dashes and underscores. See SOUNDS.md in the project folder.
