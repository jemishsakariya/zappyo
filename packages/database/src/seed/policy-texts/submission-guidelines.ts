/**
 * The game submission guidelines (P8-BE-19). `/submit-game` shows this page's text (decision 0028 section
 * 3), beside the technologies and limits it reads from the settings, so this text names no number an admin
 * can change. Facts from the code: the game types (`GAME_TYPES`, `CUSTOM` excluded from submissions), the
 * upload checks of game-pipeline.md (forbidden files, ClamAV, entry page), the external address checks, the
 * submission statuses and expiry (decision 0028 section 1), the status link in every email.
 */
import {
  heading,
  list,
  pageLink,
  paragraph,
  policyPage,
  subheading,
  type PolicyPage,
} from './policy-html.js';

const WHO = [
  heading('Who can submit'),
  paragraph(
    'Any developer or studio with the rights to a browser game may send it to us. Submitting is free. You ' +
      `must accept our ${pageLink('/developer-terms', 'developer terms')}; please read them first.`,
  ),
];

const TECHNICAL = [
  heading('What we accept'),
  paragraph(
    'Games that run in a web browser on their own, with no download, plug-in or server of their own: plain ' +
      'HTML5, Phaser, Construct, Godot, PlayCanvas, Three.js and Unity WebGL builds, sent as one ZIP file. ' +
      'We also accept a game that runs on your own website, given by its address. The form shows which kinds ' +
      'are open today and the current size limits.',
  ),
  subheading('A game sent as a ZIP file'),
  list([
    'Send the exported web build, not the project: an <strong>index.html</strong> start page with every file ' +
      'it needs, linked by relative paths.',
    'No server code or programs: files such as .php, .exe, .dll, .sh, .bat or .jar are refused, and so is ' +
      'any file that pretends to be another kind.',
    'Every file is scanned for malware. An archive that is unsafe (for example with paths that leave the ' +
      'folder, or that unpacks to far more than its size) is refused.',
    'The game runs in a sandboxed frame on its own address. It cannot open pop-up windows, leave our page ' +
      'or reach outside services we have not approved, so it must work without them.',
  ]),
  subheading('A game on your own website'),
  list([
    'Give an https address on a domain you control; we only show games from domains we trust.',
    'The page must allow being shown inside another site’s frame. We check the address before we publish ' +
      'the game and again every day; a game whose address stops working may be hidden.',
  ]),
  subheading('Playing well'),
  list([
    'Load quickly, show progress while loading, and start without extra clicks.',
    'Work with the controls and devices you list on the form; fit the screen when the window changes size.',
    'Pause sound and play when the tab is hidden, and never play sound before the player interacts.',
    'Our free Game SDK tells the player when your game is ready and can save progress for players with an ' +
      'account. It is optional, but it makes your game load better on Zappyo.',
  ]),
];

const CONTENT = [
  heading('Content rules'),
  paragraph('Zappyo is a family-friendly site. We do not accept games that contain or promote:'),
  list([
    'sexual content or nudity;',
    'realistic or excessive violence, gore or cruelty;',
    'hate, harassment or discrimination against any group or person;',
    'illegal activity, drugs, or gambling for real money or prizes;',
    'self-harm, or dangerous challenges;',
    'copies or imitations of other people’s games, characters, brands or music without permission;',
    'misleading titles, descriptions or pictures, or fake buttons and messages;',
    'collection of players’ personal data, or links that try to make players leave for other sites;',
    'malware, cryptocurrency mining, or anything that harms a player’s device.',
  ]),
  paragraph(
    'We set each game’s age classification. If your game is made for children, say so in your notes: such ' +
      'games must contain no ads or outside services of their own.',
  ),
];

const ADS_AND_SERVICES = [
  heading('Ads and outside services'),
  paragraph(
    'Tell us on the form about every ad network, analytics tool or other outside service your game uses. ' +
      'We may ask you to remove it, or decline the game. Ads in Zappyo games are requested through our Game ' +
      'SDK, never by your game on its own.',
  ),
];

const PROCESS = [
  heading('What happens after you submit'),
  list([
    'Confirm your email address with the link we send, and finish uploading your files, within the time ' +
      'the form shows. Otherwise the submission expires and its files are deleted.',
    'We scan your files and build a private preview of your game.',
    'Our team plays and reviews the game. We then approve it, ask for changes or decline it, and email you ' +
      'with the reason.',
    'If we ask for changes, upload a new version from the status page within the time given in the email.',
    'An approved game becomes a draft that our team prepares and publishes.',
  ]),
  paragraph(
    'Every email we send has a link to your submission’s status page. You may send only a few submissions a ' +
      'day from one email address, to keep the queue fair.',
  ),
];

const TIPS = [
  heading('Tips for a quick review'),
  list([
    'Write a clear description and how-to-play text, and choose good screenshots.',
    'Fill in the licence information for any outside material you used, such as fonts or music.',
    'Test the build in a few browsers, on a phone too if you list phones.',
  ]),
];

/** `/submission-guidelines`, also shown on `/submit-game`. */
export const SUBMISSION_GUIDELINES: PolicyPage = policyPage(
  'submission-guidelines',
  'Game submission guidelines',
  true,
  [...WHO, ...TECHNICAL, ...CONTENT, ...ADS_AND_SERVICES, ...PROCESS, ...TIPS],
);
