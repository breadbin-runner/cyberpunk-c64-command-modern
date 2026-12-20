'use strict';
// Keep keyboard shortcuts stable when changing the display order or hiding a module.
const NAVIGATION = Object.freeze(
  [
    { id: 'home', shortcut: '1', de: 'Startdeck', en: 'Launch deck', icon: 'play', primary: true },
    { id: 'files', shortcut: '2', de: 'Dateien', en: 'Files', icon: 'folder', primary: true },
    {
      id: 'flip',
      shortcut: '3',
      de: 'Disk Flip',
      en: 'Disk Flip',
      icon: 'disk',
      primary: true,
      tool: true,
      description: ['Disk-Sets verwalten und wechseln', 'Manage and change disk sets'],
    },
    {
      id: 'disk',
      shortcut: '6',
      de: 'Disk-Werkstatt',
      en: 'Disk workbench',
      icon: 'edit',
      primary: true,
      tool: true,
      description: ['Disk-Images öffnen und bearbeiten', 'Open and edit disk images'],
    },
    {
      id: 'hvsc',
      shortcut: '4',
      de: 'SID-Musik',
      en: 'SID Music',
      icon: 'music',
      primary: true,
      tool: true,
      description: ['SID-Musik suchen und anhören', 'Find and listen to SID music'],
    },
    { id: 'remote', shortcut: '5', de: 'Gerät steuern', en: 'Device control', icon: 'device', primary: true },
    {
      id: 'transfers',
      shortcut: '7',
      de: 'Transferzentrale',
      en: 'Transfers',
      icon: 'transfer',
      tool: true,
      description: ['Übertragungen verfolgen und fortsetzen', 'Track and resume file transfers'],
    },
    {
      id: 'pcm',
      shortcut: '8',
      de: 'PCM/REU-Studio',
      en: 'PCM/REU studio',
      icon: 'audio',
      tool: true,
      description: ['Samples für den C64 vorbereiten', 'Prepare samples for the C64'],
    },
    {
      id: 'radio',
      shortcut: '9',
      de: 'Weltradio',
      en: 'World radio',
      icon: 'radio',
      tool: true,
      description: [
        'Sender auf dem Mac oder dem Ultimate hören',
        'Listen to radio stations on your Mac or Ultimate',
      ],
    },
    {
      id: 'light',
      shortcut: null,
      de: 'Lichtstudio',
      en: 'Light studio',
      icon: 'light',
      tool: true,
      description: ['Gehäuse und Tastatur beleuchten', 'Set case and keyboard lighting'],
    },
  ].map(item => Object.freeze(item))
);
module.exports = { NAVIGATION };
