# -*- coding: utf-8 -*-
"""English manual text."""

FOOTER = {'title': 'Cyberpunk C64 Command — User Manual',
 'author': 'Cyberpunk C64 Command',
 'subject': 'User manual for Cyberpunk C64 Command on macOS and Windows',
 'running': 'Cyberpunk C64 Command — User Manual',
 'left': 'Cyberpunk C64 Command'}

BLOCKS = [('title', 'CYBERPUNK C64 COMMAND MODERN'),
 ('subtitle', 'User manual for macOS · Version 3.22.1'),
 ('lead',
  'A breadbin with a network socket is a wonderfully absurd thing. This app makes the most of it: it inserts '
  'disks, starts programs, digs through your SID archive and turns up the case lighting — all from your '
  'desk, while the C64 on the table beside you does exactly what it could already do in 1982.'),
 ('p',
  'This manual covers everything the app can do, in the order you usually need it. You do not have to read '
  'it front to back. If you already know what you are looking for, jump to the chapter.'),
 ('h2', 'Contents'),
 ('toc',
  [('1', 'What you need'),
   ('2', 'First start'),
   ('3', 'Finding your way around'),
   ('4', '⌘6 - Disk Workbench'),
   ('5', 'Starting programs: the two routes'),
   ('6', '⌘2 – Files'),
   ('7', '⌘5 – Device control'),
   ('8', '⌘1 – Launch deck'),
   ('9', 'Light Studio'),
   ('10', '⌘4 – SID music'),
   ('11', '⌘7 — Transfer Center'),
   ('12', '⌘8 — PCM/REU Audio Studio'),
   ('13', 'Changing the look'),
   ('14', 'Settings and modules'),
   ('15', 'Keyboard shortcuts'),
   ('16', 'When something goes wrong'),
   ('17', 'Thanks and small print')]),
 ('break', None),
 ('h1', '1 — What you need'),
 ('p',
  ('On your Mac you can edit disks, play SID music, prepare WAV samples and listen to World radio. '
   'Device actions require a C64 Ultimate on the same network.')),
 ('ul',
  ['A Mac with Apple Silicon running macOS 13 or later.',
   'For device features, a <b>C64 Ultimate</b> or Ultimate 64 board on the same network. Enable its REST '
   'interface; the File Manager also uses FTP.',
   'The Ultimate <b>IP address</b> or host name, shown in its network settings.',
   'Optional: D64, D71 or D81 images, PRG, CRT, SID or MOD files, and an unpacked High Voltage SID '
   'Collection.']),
 ('p',
  'You can open disk images and edit D64 files locally without a device connection. An indexed SID '
  'Collection can be searched offline; playing a tune on the Ultimate needs a connection.'),
 ('h2', 'Installing on a Mac'),
 ('ol',
  ['Open the Apple Silicon package and copy the app to <b>Applications</b>.',
   'If macOS asks on the first launch, open the app context menu and choose <b>Open</b>. Follow the '
   'displayed confirmation.']),
 ('h2', 'Use an existing profile'),
 ('p',
  ('Modern uses the main application’s local profile. Quit the other edition before opening Modern with '
   'the same profile.')),
 ('tip',
  ('GOOD TO KNOW',
   'You may leave the Ultimate address empty while working with local disks. Add it in Settings whenever you '
   'are ready to connect the device.')),
 ('h1', '2 — First start'),
 ('p',
  ('Escape skips the start animation. Open the launch deck immediately for local use, or follow the assistant through four choices. It shows a review '
   'on its fifth page.')),
 ('h2', 'The setup wizard'),
 ('ol',
  ['Choose your language.',
   'Choose animations or reduced motion. <b>Preview startup animation</b> opens the preview.',
   'Choose a discovered Ultimate, enter an address or select <b>Continue without a device</b>.',
   'Choose the view you want the app to open with.']),
 ('p',
  ('On the review page you can change each choice. <b>Open app</b> applies the settings. Open the '
   'review directly from <b>Settings → Help</b> at any time.')),
 ('tip',
  ('PASSWORDS ARE OPTIONAL',
   'If your Ultimate requires a network or FTP password, enter it later under Settings → Connection. '
   '“Save password securely” keeps it protected on this computer; without that option it lasts only for '
   'the current session.')),
 ('h2', 'Changing the connection later'),
 ('ol',
  ['Click the connection status at the top right or open <b>Settings → Connection</b>.',
   'Turn on <b>Enable Ultimate</b>.',
   'Choose a discovered device or enter its address and optional network password.',
   'Click <b>Save &amp; connect</b>.']),
 ('p',
  'When it works, the top right shows <b>Connected</b> and the detected firmware. Turn on <b>Connect '
  'automatically</b> if you want the app to reconnect at the next launch.'),
 ('h2', 'Connecting the File Manager'),
 ('p',
  'The File Manager (⌘2) talks to the Ultimate directly over FTP. The connection is built into the app — you '
  'need neither a helper program nor an open terminal window.'),
 ('ol',
  ['Under <b>File Manager · FTP</b>, enter the user name. This is usually <font '
   'face="Courier">anonymous</font>.',
   'If the FTP account has a password, enter it in the field below.',
   'Click <b>Save &amp; connect</b>. When you open <b>⌘2</b>, the File Manager connects by itself.']),
 ('tip',
  ('NO SECOND PROGRAM NEEDED',
   'FTP is built into the app and uses the same Ultimate address. No terminal window is required. Network '
   'and FTP passwords can be saved securely and independently if you choose.')),
 ('h1', '3 — Finding your way around'),
 ('p',
  ('In a wide window the workspaces appear on the left. In a narrow window open <b>Choose workspace</b>. '
   'The active workspace is highlighted. Press Tab, then Enter to skip straight to the workspace.')),
 ('h2', 'The launch deck'),
 ('p',
  ('On the launch deck (⌘1), drop a file or choose <b>From computer…</b>. With device functions '
   'enabled, <b>From Ultimate…</b> is also available. Select a disk and choose <b>View directory</b> to '
   'see its files. This action is highlighted when the Ultimate is offline.')),
 ('h2', 'Tools and shortcuts'),
 ('p', '<b>All tools ›</b> on the launch deck opens the overview with Disk Flip, SID Music, Disk Workbench, Transfers, PCM/REU Studio, World Radio and Light Studio.'),
 ('p', 'File access (FTP) connects when needed. A failed connection attempt is reported separately.'),
 ('h2', 'The status line'),
 ('p',
  'Feedback on the active page tells you what is happening or what just happened. Longer jobs show progress. '
  'The connection indicator sits at the top right in the header.'),
 ('h2', 'Settings'),
 ('p',
  ('<b>Settings</b> opens Connection, Appearance, Modules and Help. Check network settings under '
   '<b>Connection</b>. Close the panel to return to your workspace.')),
 ('h2', 'Info, help and view size'),
 ('p',
  ('<b>About</b> shows the version and feedback options. Both manuals are under <b>Settings → '
   'Help</b>. Use Cmd + Plus or Minus to change zoom and Cmd + 0 to restore it.')),
 ('h2', 'Drag and drop'),
 ('p',
  ('When you drag files from Finder, Explorer or an app list, the active page shows suitable targets. '
   'Read the label: <b>Prepare</b> puts files in a local list, <b>Upload to Ultimate</b> writes to '
   'device storage and <b>Copy to D64</b> changes the open image. In Appearance you can enable instant '
   'start for a single file dropped on the launch deck.')),
 ('h2', 'Drag and drop: a quick tour'),
 ('table',
  (['You drag ...', 'What happens'],
   [['One D64 into ⌘6', 'The Workbench shows its directory. Another single D64 replaces that view.'],
    ['Several disks', 'They enter Disk Flip in the order added. Nothing is mounted yet.'],
    ['PRG to local list', 'The file is prepared. Only Copy to D64 writes into the open disk.'],
    ['Files in ⌘2',
     'Prepare local files makes a local list. Upload to Ultimate sends them to the current folder.'],
    ['SID into ⌘4', 'Own SIDs opens and shows the imported tune’s details.']])),
 ('p',
  'You may drag several selected files together within the app. If you prefer clicking, buttons offer the '
  'same steps. What matters is the label of the target where you release the files.'),
 ('break', None),
 ('h1', '4 — ⌘6: The Disk Workbench'),
 ('lead', 'Open a disk image, look through its files and choose what to do with them at your own pace.'),
 ('h2', 'Open and close an image'),
 ('p',
  '<b>Open disk image</b> loads a D64, D71 or D81 from your computer. Dropping one disk into the Workbench '
  'also opens it. Drop several at once and they form an ordered <b>Disk Flip</b> set. You may open another '
  'single disk at any time; it replaces the current directory view.'),
 ('p',
  '<b>Clear directory</b> only closes the image currently on screen. It does not erase any file inside that '
  'image, and Disk Flip remains in place. If you have unsaved edits, the app asks before closing or '
  'switching.'),
 ('h2', 'Directory and preview'),
 ('p',
  ('Select an entry on the left to see relevant actions and a preview on the right. Koala and Hires '
   'pictures appear as images, SID files show music details, BASIC programs as readable listings and '
   'other files as hex. Double-click or press Enter to start a suitable program. In narrow workspaces '
   'the file list and preview use a compact layout. They stack when space is very limited.')),
 ('p',
  'Use the filter on crowded disks. Empty entries remain visible but cannot be started. In <b>Disk Workbench → Disk analysis → '
  'Directory</b> you can see the original characters on the C64’s 40-column grid. On disks with directory '
  'art, the lines, blocks and reverse-video characters in the filenames form a picture. <b>BAM</b> shows '
  'occupied and free sectors.'),
 ('h2', 'Move files'),
 ('table',
  (['Route', 'Result'],
   [['Computer → local list', 'Prepare PRG, SEQ or USR files. The image has not changed yet.'],
    ['Local list → D64', 'Copy selected files into the open D64, then choose Save a copy….'],
    ['Disk → local list', 'Take a copy out of the image. Save to computer makes it permanent.'],
    ['Drop one disk', 'Open it in the Workbench; several disks fill Disk Flip.']])),
 ('p',
  'Buttons also let you add or extract files and place them in the collection basket. A D64 import accepts '
  'up to 64 PRG, SEQ or USR files per operation, each at most 1 MB. D71 and D81 can be viewed and extracted; '
  'directory editing is limited to D64.'),
 ('h2', 'Save and collect'),
 ('p',
  'Edits to a D64 first live only in the open working copy. <b>Save a copy…</b> writes a new image to your '
  'computer. Use the <b>collection basket</b> to gather files from several images or from your computer and '
  'create a new disk.'),
 ('tip',
  ('UNUSUAL DISKS',
   'For supported 40-track D64 images, the BAM also shows the extra tracks. When a format cannot be read '
   'safely, risky write actions stay unavailable. Keep a copy before editing an important image.')),
 ('h2', 'Disk Flip (⌘3)'),
 ('p',
  ('Open <b>Disk Flip</b> from navigation or choose <b>Open disk set</b> on the launch deck. Add D64, '
   'D71 or D81 files, choose drive A or B and select the desired side in the list. The insert button '
   'names the selected disk. The change is read-only and preserves the running program.')),
 ('p',
  ('Load and export a set beside Add disks. Below the list you can name it or save a local session. From the Disk workbench choose '
   '<b>Manage disk → Open disk set</b> to go directly to your set.')),
 ('break', None),
 ('h1', '5 — Starting programs: the two routes'),
 ('lead',
  'A disk has a quick start route and a route using real LOAD commands. If a demo stalls with the first '
  'route, try the second.'),
 ('h2', 'Mount and start'),
 ('p',
  'The app inserts the image, takes the program out of it and pushes it straight into the memory of the C64. '
  'That is fast and works for the vast majority of programs.'),
 ('h2', 'Start via LOAD'),
 ('p',
  'Here the app does what you would otherwise type yourself: it inserts the image, resets the C64, waits for '
  'BASIC to come up and then types <font face="Courier">LOAD"*",8,1</font> followed by <font '
  'face="Courier">RUN</font> — character by character into the keyboard buffer, as if you were sitting '
  'there.'),
 ('p',
  'It is slower but more honest: the program really is loaded from the disk, with everything that entails. '
  'Demos with their own fast loader need exactly that, because their loader wants to reach the disk itself.'),
 ('tip',
  ('THE APP REMEMBERS WHAT WORKED',
   'Whichever route worked for an image is remembered. Next time the app takes the right one straight away. '
   'You can always pick the other one anyway.')),
 ('p',
  'A word on patience: after inserting the image the app waits a few seconds before resetting the C64. '
  'Inserting throws the drive off its stride for a moment, and a reset landing in the middle of that helps '
  'nobody. After that, loading takes as long as loading from a real disk takes.'),
 ('h2', 'SID files'),
 ('p',
  'You can play a SID tune locally on your Mac. Choose device output to play it on the Ultimate.'),
 ('h2', 'Insert only, or start?'),
 ('p',
  '<b>Mount only</b> changes the disk in the chosen drive without a reset or program start. <b>Mount and '
  'start</b> launches the first suitable PRG entry. If there is no startable PRG, you can still insert the '
  'disk and continue at the C64 yourself.'),
 ('break', None),
 ('h1', '6 — ⌘2: Files'),
 ('lead', 'Browse your Ultimate folders directly from the app.'),
 ('p',
  'The current path sits at the top. Double-click a folder to enter it; use the path bar to go back. Search '
  'and sorting help with large directories. Selecting a file shows only relevant actions on the right.'),
 ('h2', 'Transfer files from your computer'),
 ('ol',
  ['Click <b>Choose files</b> or drop files onto <b>Prepare local files</b>. They appear in the local list.',
   'Select one or more files and click <b>Upload selected</b>, or drag them onto <b>Upload to Ultimate</b>. '
   'The current folder is the destination.',
   'Wait for confirmation. The local list is only a working list; <b>Clear list</b> does not delete the '
   'source files.']),
 ('p',
  'Dragging a file from the Ultimate to a local list makes a copy there. <b>Save to computer</b> saves it '
  'permanently. Renaming or deleting an Ultimate file, on the other hand, affects the file on the device and '
  'requires a deliberate action.'),
 ('h2', 'Disk images and programs'),
 ('p',
  'Select a D64, D71 or D81 and choose <b>Open in Workbench</b> to see its directory. <b>Add to Disk '
  'Flip</b> prepares it for later changes. <b>Mount</b> inserts it without reset; <b>Mount &amp; Reset</b> '
  'restarts the C64 too. PRG, CRT and SID files show a suitable start or play action.'),
 ('tip',
  ('DIRECTLY FROM THE ULTIMATE',
   'An image already on the Ultimate can be mounted from its location there. For editing, the Workbench '
   'opens a working copy; only an explicit save action writes a file to your computer.')),
 ('p',
  ('When connected, Files opens with the Ultimate directory. Staged local files remain available in the local tray. FTP is built in. If the list stays empty, check the '
   'address, FTP user and optional FTP password under Settings → Connection.')),
 ('h1', '7 — ⌘5: Device control'),
 ('lead', 'Everything you would otherwise have to get up and press buttons for.'),
 ('table',
  (['Area', 'What you find'],
   [['Drives A and B', 'Insert an image, eject, reset the drive, switch it on and off.'],
    ['C64 control', 'Reset, reboot, pause and continue, menu button.'],
    ['System', "The Ultimate's heavier commands — to be used with care."],
    ['Configuration', 'Store changes permanently in the Ultimate.']])),
 ('p',
  '<b>Insert image</b> transfers whatever image is currently open in the workbench as a read-only test copy. '
  'For real work with a disk, go through the File Manager instead.'),
 ('tip',
  ('JIFFYDOS',
   'Modern detects compatible ROMs on the Ultimate. If they are missing, choose <b>Set up…</b> and '
   'select your purchased ZIP or the original C64 and 1541-II files. Confirm the C64 restart when '
   'turning JiffyDOS on or off. The selection applies to this device session. The files stay on the Ultimate.')),
 ('h1', '8 — ⌘1: Launch deck'),
 ('lead', 'Choose a file, check the action, then start it when you are ready. The page stays easy to scan.'),
 ('ol',
  ['Click <b>From computer…</b> or drop a file onto the card. PRG, CRT, SID, MOD, D64, D71 and D81 are '
   'accepted.',
   'For a disk image, choose drive A or B. <b>Mount only</b> changes the disk without starting a '
   'program; <b>Mount and start</b> launches a suitable PRG entry.',
   'For PRG or CRT choose <b>Start</b>; for SID or MOD choose <b>Play</b>. MOD playback depends on your '
   'firmware.']),
 ('p',
  'Another single D64 replaces the selection in the card. Drop several D64, D71 or D81 files together to add '
  'them to Disk Flip; none is mounted yet. You can also load a saved set file here.'),
 ('h2', 'From the Workbench and Disk Flip'),
 ('p',
  'Expand <b>From Disk Workbench</b> to start its selected PRG or play a SID. This area is collapsed by '
  'default. <b>In launch deck</b> on a Disk Flip item prepares that exact disk at the top. The Workbench '
  'switches to the same image; the Disk Flip list stays intact.'),
 ('tip',
  ('CHANGING DISKS DURING A GAME',
   'For multi-part games and demos, use the next disk in Disk Flip. The change only inserts another image; '
   'it does not automatically reset the C64.')),
 ('break', None)]
