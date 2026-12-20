# -*- coding: utf-8 -*-
"""English manual text."""

import json, subprocess
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
PROJECT_EMAIL = json.loads((ROOT / "src/contact.json").read_text(encoding="utf-8"))["email"]
NAVIGATION = json.loads(subprocess.check_output(['node', '-e', "console.log(JSON.stringify(require('./src/navigation.cjs').NAVIGATION))"], cwd=ROOT, text=True))

BLOCKS = [('h1', '9 — The Light Studio'),
 ('lead', 'Choose <b>Case</b> or <b>Keyboard</b> at the top to adjust the lighting for that zone.'),
 ('p',
  'Choose a <b>Mode</b> and adjust <b>Brightness</b>. Depending on the mode, you can also change '
  'the colour, tint or pattern. The photo of the C64 Ultimate shows a preview. Use <b>Refresh</b> '
  'to read the current settings for the selected zone from the device.'),
 ('p',
  'Under <b>Light scenes</b> you will find 30 scenes in three banks. Select a bank to browse its ten '
  'scenes. Clicking a scene applies it immediately to both the case and the keyboard.'),
 ('tip',
  ('CHANGES ON THE DEVICE',
   'When you change a setting or release the brightness slider, the app sends the value to your '
   'Ultimate. Wait for the response before making the next change.')),
 ('h1', '10 — ⌘4: The SID Collection'),
 ('lead',
  'Over 60,000 tunes, and you are looking for one. This module turns that into a matter of seconds — '
  'and plays what you find on real silicon.'),
 ('h2', 'Setting it up once'),
 ('p',
  'The module works with the <b>High Voltage SID Collection</b>, which you download from hvsc.c64.org. '
  'Unpack it on your computer — inside, the folder is usually called <font '
  'face="Courier">C64Music</font>.'),
 ('ol',
  ['Open ⌘4 and click <b>Choose HVSC folder</b>.',
   'Pick the folder you unpacked.',
   'Wait a moment while the app takes stock of the collection.']),
 ('p',
  'After that the top line says how many tunes were found and when the index was made. It is kept, so '
  'everything is there immediately at the next start. If you have updated the collection, <b>Read '
  'again</b> picks up the changes.'),
 ('tip',
  ('WHAT THE APP KEEPS — AND WHAT IT DOES NOT',
   'Only paths, titles and composers are stored, not the music files themselves. The index is a list, '
   'not a second archive. Nothing is put on the Ultimate: to play a tune, that one file goes across, a '
   'few kilobytes, and that is it.')),
 ('h2', 'Searching'),
 ('p',
  'Just start typing. <b>Every word has to match</b> — so "hubbard commando" shows only what hits both, '
  'instead of inflating the result list. Upper and lower case make no difference, and neither do the '
  'underscores in the file names.'),
 ('p',
  'The exact title comes before the variation: for "commando", <i>Commando</i> ranks above <i>Commando '
  'Remix</i>. The buttons underneath narrow things down to musicians, games or demos.'),
 ('h2', 'Listening'),
 ('p',
  ('Choose <b>Listen to example</b> to run SID Check at low volume on your Mac. Select a collection item to see '
   'playback options. If local SID playback continues while you switch workspaces, stop it in the '
   'header.')),
 ('p',
  'Whatever you like, put aside with <b>Add to basket</b> — and build a disk from it later in the '
  'workbench.'),
 ('h2', 'Giving stars'),
 ('p',
  'Under the title sit five stars. Click the third and the tune has three. Click the same star again '
  'and the rating is gone — no separate clear button needed.'),
 ('p',
  'Rated tunes rise to the top of the result list and show their stars there. The <b>Rated</b> button '
  'hides everything else — turning the huge archive into your own shortlist.'),
 ('tip',
  ('YOUR RATINGS SURVIVE A MOVE',
   'What is stored is the path inside the collection, not the full one. Move the HVSC folder to another '
   'disk or read it in again, and your stars stay where they are.')),
 ('h2', 'Your own SID files'),
 ('p',
  'In <b>Own SIDs</b>, add SID files with the button or drop them anywhere in the module. They appear '
  'apart from the HVSC and can be removed there. Selecting a result shows its details on the right.'),
 ('h2', 'Scenes for tunes'),
 ('p',
  'Each tune can have <b>one</b> scene, such as Arcade, Space or Cyberpunk. Expand <b>My scene</b> on '
  'the right and click a scene: the assignment saves immediately. Clicking a different scene replaces '
  'it; clicking the selected one again removes it. There is no separate Save button.'),
 ('p',
  '<b>Create own scene</b> adds one more scene with a name of your choice. The name may be up to 24 '
  'characters and must differ from the five built-in scene names. Scene assignments stay local to this '
  'computer; <b>Export scenes</b> and <b>Import scenes</b> let you back them up or carry them across.'),
 ('h2', 'Choose scene images'),
 ('p',
  '<b>Scene images</b> opens a wide gallery with 15 motifs. Choose the scene, pick a motif and confirm '
  'with <b>Apply</b>. You can use your own PNG, JPG or WEBP image up to 10 MB instead. A square image '
  'of at least 512 × 512 pixels is recommended; the preview shows the square crop. <b>Restore '
  'original</b> brings back the default image.'),
 ('tip',
  ('SCENE AND IMAGE ARE DIFFERENT',
   'A scene assigns a tune to a group and saves at once. Its scene image is the shared artwork for that '
   'group; confirm an image change with Apply in the image dialog.')),
 ('break', None),
 ('h1', '11 — ⌘7: Transfer Center'),
 ('lead', 'See uploads and downloads together, including their progress and destination.'),
 ('p',
  'Files sent from the File Manager enter the Transfer Center. Each job shows its status and '
  'transferred bytes. You can continue adding files while another transfer runs; the queue belongs to '
  'the current app session.'),
 ('h2', 'Upload and download'),
 ('p',
  ('Choose the destination folder in the Transfer Center. An upload keeps the folder selected when you queued it. A download asks where to save the '
   'file on your computer. Existing local files are replaced only after the download has finished. '
   'Choose “Choose downloads on Ultimate” to open the file picker with download as the primary action.')),
 ('p',
  'If a name already exists on the Ultimate, choose to skip it, use a new free name or explicitly '
  'replace it. Read the conflict prompt before continuing; it may appear while you are on another '
  'module.'),
 ('h2', 'Cancel or retry'),
 ('p',
  'Cancel one job or the whole pending queue. Failed and cancelled jobs can be retried individually; '
  'completed files are not sent again. Switching to a different Ultimate cancels the old queue. A '
  'cancelled FTP upload can leave an incomplete file, so a retry may ask about the name again.'),
 ('h1', '12 — ⌘8: PCM/REU Audio Studio'),
 ('lead', 'Turn a WAV file into C64 sample playback, or save a project and continue later.'),
 ('h2', 'Play the first selection'),
 ('ol', ['Connect your Ultimate under <b>⌘, → Connection</b>. Press <b>⌘8</b> to open PCM/REU Studio, then choose <b>Open WAV</b>.', 'Set the start and end points, choose the sample rate and preview the cut. Wait for <b>Sample ready</b>.', 'Click <b>Play in Command OS</b>. Confirm on the Mac when starting from BASIC or replacing a running C64 program. Modern can reuse a compatible Command OS session.', 'After the transfer, the C64 verifies the sample marker in REU memory and starts the graphical player. Keep Modern open for the next selection.']),
 ('figure', ('en-03-pcm.png', 'A WAV prepared on the Mac. The start and end points define the selection.')),
 ('h2', 'Load the next selection'),
 ('p', 'Press <b>Q</b> in the player to return to <b>Sample from Mac</b>. On the Mac, open the next WAV or change the start and end points. When the selection is ready, press <b>Return once</b> on the C64. The percentage increases during the transfer. When the screen shows <b>100%</b> and <b>Ready</b>, press <b>Space</b> to start the new selection.'),
 ('p', 'Inside the player, Space pauses or resumes playback. <b>S</b> stops, <b>R</b> restarts and <b>L</b> toggles looping. Press <b>⌘K</b> for the Mac live keyboard and wait for input to become active.'),
 ('figure', ('en-07-c64-player.png', 'The graphical C64 player with a test signal. The image is the running program’s bitmap captured in an emulator.')),
 ('h2', 'Music-reactive lighting'),
 ('p', 'Open <b>Standalone player and export (Q returns to BASIC)</b>. Enable <b>Music-reactive lighting</b> and choose <b>Transfer &amp; play</b>. Confirm the proposed changes. '
  'The case and keyboard follow the detected beats. Press S or Q, or let the sample finish, and Modern restores the previous settings. '
  'SPACE pauses audio and pulses. <b>End light profile</b> in Modern keeps audio playing. For an offline player package, set up SID Music on the Ultimate.'),
 ('h2', 'Device requirements'),
 ('p',
  'Set the Ultimate to 16 MB REU, enable Ultimate Audio and its sampler output, and enable Ultimate DMA '
  'Service in network settings. Command Interface is not needed. If the device check or REU transfer '
  'fails, the app does not start the PRG.'),
 ('h2', 'Save your work and other exports'),
 ('p',
  'Save an Audio Project (.pcmstudio) to preserve the imported mono source, selection and settings. '
  'Use the export buttons by the waveform to save PCM, WAV, a REU image or file information. The general PCM, WAV, REU and information exports are '
  'for your own programs; they do not contain the matching Player signature.'),
 ('p',
  'For a manual C64 start, save the separate Player ZIP. It contains a matching 16 MB REU image and '
  'PRG. Load the image into the Ultimate REU before starting the PRG; copying the image to SD or USB '
  'storage does not load REU memory. An empty or different REU makes the PRG report that no matching '
  'sample was found.'),
 ('tip',
  ('KEEP BOTH FILES TOGETHER',
   'The raw REU export under additional exports is not the signed Player image. For manual playback use '
   'the REU image and PRG from the same Player ZIP.')),
 ('h1', '13 — Changing the look'),
 ('lead', 'Make the interface your own without facing every control at once.'),
 ('p',
  'The <b>Design Editor</b> has its own icon in Settings. You can also open it through <b>View → '
  'Design</b> or with <b>Cmd/Ctrl + Shift + D</b>. Changes appear at once in the app while the editor '
  'stays in its own window.'),
 ('h2', 'Start with a look'),
 ('p',
  'Four ready-made looks sit at the top: Original, C64 blue, Green monitor and Amber. Below them, '
  'choose <b>Colors</b>, <b>Typography</b>, <b>Arrangement</b> or <b>Details</b>. Common settings are '
  'visible first; expand more colors and sizes only when you need them.'),
 ('p',
  'Arrangement controls density and module order. The order affects the home screen and navigation bar; '
  'fixed shortcuts ⌘1 through ⌘9 stay put. The editor warns if a color combination makes text '
  'difficult to read.'),
 ('h2', 'Save or discard'),
 ('p',
  '<b>Save</b> keeps your draft. <b>Discard</b> returns to the last saved design. The three-dot menu '
  'can restore the defaults or export and import your design as a file.'),
 ('tip',
  ('VIEW TOO SMALL OR TOO LARGE?',
   'Use Cmd + Plus/Minus on a Mac or Ctrl + Plus/Minus on Windows to change view size. Cmd/Ctrl + 0 '
   'resets zoom. The hint also appears at the bottom of the Design Editor.')),
 ('h1', '14 — Settings and modules'),
 ('p',
  'Navigation includes <b>Settings</b> and <b>About</b>. Settings opens on Connection.'),
 ('table',
  (['Area', 'What it does'],
   [['Language', 'German or English for Modern and new C64 programs. Press G in the PCM player or station list to switch languages. During radio playback the C64 follows the app language.'],
    ['Ultimate', 'Device features, address, optional network password and automatic connection.'],
    ['File Manager · FTP', 'FTP user and optional FTP password for the same Ultimate.'],
    ['Save securely',
     'Keep network and FTP passwords independently in protected storage on this computer.'],
    ['Startup &amp; appearance', 'Start module, reduced animations and access to the Design Editor.'],
    ['Modules', 'Hide sections you do not use from navigation and the home screen.'],
    ['Manual', 'Open this PDF in German or English.'],
    ['Reset connection', 'Remove saved connection details; disk sets and appearance remain.']])),
 ('p',
  'Without <b>Save securely</b>, passwords are available only during the current app session. If '
  'protected storage is unavailable on your computer, the option cannot be switched on.'),
 ('h2', 'About'),
 ('p',
  ('Open <b>About</b> from the sidebar or the application menu on your Mac. '
   'Alongside the original portrait of Breadbin Runner, you’ll find the app version and options for feedback. '
   'Both manuals are under <b>Settings → Help</b>.')),
 ('h1', '15 — Keyboard shortcuts'),
 ('table',
  (['Key', 'Effect'],
   [[f'⌘{item["shortcut"]}', item['en']] for item in NAVIGATION if item['shortcut']] +
   [ [ '⌘,', 'Settings'],
    [ '⌘K', 'Live keyboard'],
    ['Cmd/Ctrl+Shift+D', 'Open the Design Editor'],
    ['Cmd/Ctrl + Plus', 'Enlarge the view'],
    ['Cmd/Ctrl + Minus', 'Reduce the view'],
    ['Cmd/Ctrl + 0', 'Reset the view size'],
    ['Arrow keys', 'Move through lists'],
    ['Enter', 'Open or start a suitable selection'],
    ['Double-click', 'Open a folder or start a suitable program'],
    ['Esc', 'Close a dialog']])),
 ('p', '⌘1 opens the launch deck. ⌘9 opens World radio. The Mac is selected if no Ultimate is configured. '
  'Use the country filter to narrow down the 20 stations. Your selection stays visible in the output panel.'),
 ('p', 'On the C64, left and right browse countries. Press 1 to 4 to play a station in the list. '
  'During playback, left and right change stations. SPACE stops and opens the station list.'),
 ('p', 'For lighting that follows the music, enable the lighting option and confirm the changes at startup in Modern. '
  'The profile stays active across stations. Stopping playback restores your previous settings.'),
 ('break', None),
 ('h1', '16 — When something goes wrong'),
 ('h2', 'The app cannot find the Ultimate'),
 ('ul',
  ['Are your computer and the Ultimate on the same network? A guest network often keeps devices apart.',
   'Is the IP still right? Many routers hand out a different one after a restart. Check the Ultimate '
   'menu.',
   'Is the REST interface switched on in the firmware?',
   'If your Ultimate has a password set, the app needs it too.']),
 ('h2', 'On macOS: "Repair network access"'),
 ('p',
  'macOS asks exactly once whether a program may reach devices on the local network. If that was '
  'declined back then — or the prompt appeared behind another window and went unanswered — the app will '
  'never find the Ultimate, no matter how correct the address is. From the outside it looks as if the '
  'device simply will not answer.'),
 ('p',
  'Under <b>File → Repair network access</b> the app explains this and, if you want, opens the relevant '
  'settings pane directly. There, under <b>Privacy &amp; Security → Local Network</b>, the switch for '
  'Cyberpunk C64 Command has to be on. Then quit the app once and start it again.'),
 ('tip',
  ('WHY NO PROGRAM CAN FIX THIS ITSELF',
   'The decision lives in a system database only you may change. No program can trigger that prompt '
   'again — it can only take you to the right place.')),
 ('h2', 'The File Manager will not connect'),
 ('p',
  ('Check the address and local network. Under <b>Settings → Connection → Advanced connection '
   'settings</b> check the FTP user and password, then select <b>Save &amp; connect</b>.')),
 ('h2', 'A demo will not start'),
 ('p',
  'Try <b>Start via LOAD</b>. Demos with their own fast loader really do want to load from the disk, '
  'and the direct route into memory skips exactly that. If loading takes noticeably long: that is '
  'normal — a real disk is a real disk.'),
 ('h2', 'A disk looks strange'),
 ('p',
  'Images with an unusual number of tracks or their own file system cannot always be read. The app says '
  'so and leaves deleting alone rather than guessing. Looking at files and taking them out usually '
  'still works.'),
 ('h2', 'The SID Collection barely finds anything'),
 ('p',
  'Then the folder you picked probably does not point at the full collection but at an update package '
  'or a subfolder. Make sure to choose the folder that contains <font face="Courier">C64Music</font> — '
  'the top line says how many tunes were found. For the complete collection that is tens of thousands.'),
 ('h2', 'Something else'),
 ('p',
  'Read the feedback in the module where you were working first; it often names the step that failed. '
  'If a connection is stuck, check Settings and try again after reopening the app.'),
 ('h2', 'Drag and drop is not working'),
 ('p',
  'Wait for the current operation to finish and drop the file on one of the targets shown. One disk '
  'opens its directory in the Workbench; several go to Disk Flip. To write into a D64, open it first. '
  'Check the extension too: the local lists accept PRG, SEQ and USR.'),
 ('h2', 'Disk Flip shows a disk but starts nothing'),
 ('p',
  ('Select an entry in the set and use the insert button showing its filename. Disk Flip changes the '
   'disk while the C64 program keeps running. Use the launch deck to start a program.')),
 ('h1', '17 — Thanks and small print'),
 ('h2', 'License and software used'),
 ('p', 'The app code is GPL-2.0-or-later. FFmpeg is LGPL-2.1-or-later, libsidplayfp is GPL-2.0-or-later, and C64 Pro Mono has its own license from Style. Full notices are included in the package.'),
 ('p', 'Email feedback: ' + PROJECT_EMAIL + '. Choose <b>Report an issue</b> to open GitHub Issues.'),
 ('h2', 'Load a custom font'),
 ('p', 'Under Settings → Appearance, load a TTF, OTF, WOFF or WOFF2 file up to 5 MB. The app copies it into your profile. Reset restores C64 Pro Mono and deletes that copy. You are responsible for the license of the font file you load.'),
 ('h2', 'Custom stations'),
 ('p', 'Under World Radio → Discover stations, add, edit or delete a custom station by name and HTTP or HTTPS stream URL. The app checks the stream before saving. Reopen World Radio on the C64 afterwards.'),
 ('p', 'Choose “Load station pack…” to import a JSON file. The selected filename appears next to the button. Enable the custom light color switch to choose a color for this station.'),
 ('p', "This app would not exist without other people's work. Thanks go to:"),
 ('ul',
  ['The <b>Ultimate</b> team for the hardware and the open interface that makes all of this possible.',
   'The curators of the <b>High Voltage SID Collection</b>, who have held together a music archive '
   'without equal for decades.',
   'Style, for the <b>C64 Pro Mono</b> typeface that gives this app its face.',
   'Everyone still writing demos, games and music for a home computer from 1982.']),
 ('p',
  'Cyberpunk C64 Command is a community fan project with no connection to Commodore, the Ultimate team or '
  'the High Voltage SID Collection. Send ideas through <b>Email feedback</b> under About this app or '
  'use the project page on GitHub.'),
 ('p',
  ('SID Check uses a steady noise signal. The High Voltage SID Collection is distributed separately '
   'under the terms at hvsc.c64.org.')),
 ('p',
  'And one more thing no manual can really write down: the best part of all this is not the interface. '
  'It is the moment the screen next to you flashes blue, the drive starts rattling and something gets '
  'going that somebody wrote forty years ago.'),
 ('space', 14),
 ('p', '<font color="#6c5eb5" face="Courier">READY.</font>')]
