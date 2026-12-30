import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/** Compila macros legibles a expresiones nativas de Realtime Database. */
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = path.join(rootDir, 'database.rules.source.json');
const outputPath = path.join(rootDir, 'database.rules.json');

const node = (id) => `root.child('users').child(${id})`;
const admin = `(auth != null && ${node('auth.uid')}.child('role').val() == 'admin' && ${node('auth.uid')}.child('active').val() == true)`;
const tourist = `(auth != null && auth.token.firebase.sign_in_provider == 'anonymous')`;
const operational = `(auth != null && auth.token.firebase.sign_in_provider != 'anonymous' && ${node('auth.uid')}.child('active').val() == true && ${node('auth.uid')}.child('role').val().matches(/^(admin|guide|staff)$/))`;
const activeTour = `(root.child('tours').child({{tourId}}).child('status').val() == 'active')`;
const assignedGuide = `(auth != null && ${node('auth.uid')}.child('role').val() == 'guide' && ${node('auth.uid')}.child('active').val() == true && root.child('tours').child({{tourId}}).child('guideId').val() == auth.uid)`;
const assignedStaff = `(auth != null && ${node('auth.uid')}.child('role').val() == 'staff' && ${node('auth.uid')}.child('active').val() == true && root.child('tours').child({{tourId}}).child('staffIds').child(auth.uid).val() == true)`;
const monitor = `(${admin} || ${assignedGuide} || ${assignedStaff})`;
const sessionNode = `root.child('temporarySessions').child(auth.uid)`;
const ownSession = `(${tourist} && ${sessionNode}.child('tourId').val() == {{tourId}} && ${sessionNode}.child('revoked').val() == false && ${sessionNode}.child('expiresAt').isNumber() && ${sessionNode}.child('expiresAt').val() > now)`;
const reportableSession = `(${tourist} && ${sessionNode}.child('tourId').val() == {{tourId}} && ${sessionNode}.child('revoked').val() == false && ${sessionNode}.child('expiresAt').isNumber() && now - ${sessionNode}.child('expiresAt').val() <= 86400000)`;
const simpleGuide = (tourId) => assignedGuide.replaceAll('{{tourId}}', tourId);
const simpleStaff = (tourId) => assignedStaff.replaceAll('{{tourId}}', tourId);
const simpleAdmin = admin;
const simpleOperational = operational;

const helpers = {
  isAdmin: () => admin,
  isTourist: () => tourist,
  isOperational: () => operational,
  tourIsActive: (tourId) => activeTour.replaceAll('{{tourId}}', tourId),
  isAssignedGuide: (tourId) => simpleGuide(tourId),
  isAssignedStaff: (tourId) => simpleStaff(tourId),
  canMonitorTour: (tourId) => monitor.replaceAll('{{tourId}}', tourId),
  ownSessionMatches: (tourId) => ownSession.replaceAll('{{tourId}}', tourId),
  ownSessionCanReport: (tourId) => reportableSession.replaceAll('{{tourId}}', tourId),
  canReadTour: (tourId) => `(${admin} || ${simpleGuide(tourId)} || ${simpleStaff(tourId)} || ${ownSession.replaceAll('{{tourId}}', tourId)})`,
  canTouristReadLocation: (tourId) => `(${ownSession.replaceAll('{{tourId}}', tourId)} && ${activeTour.replaceAll('{{tourId}}', tourId)})`,
  validGuidePresence: () =>
    `(newData.exists() && newData.child('guideId').val() == auth.uid && newData.child('status').val().matches(/^(live|paused|offline)$/) && newData.child('connection').val().matches(/^(online|offline)$/) && newData.child('capturedAt').isNumber() && newData.child('capturedAt').val() <= now + 60000 && (newData.child('connection').val() == 'offline' || newData.child('capturedAt').val() >= now - 120000))`,
  canReadMessages: (tourId) => `(${monitor.replaceAll('{{tourId}}', tourId)} || (${ownSession.replaceAll('{{tourId}}', tourId)} && ${activeTour.replaceAll('{{tourId}}', tourId)}))`,
  canSendMessage: (tourId) => `(${admin} || ((${simpleGuide(tourId)} || ${simpleStaff(tourId)}) && ${activeTour.replaceAll('{{tourId}}', tourId)}) || (${ownSession.replaceAll('{{tourId}}', tourId)} && ${activeTour.replaceAll('{{tourId}}', tourId)}))`,
  validMessage: () => `(newData.exists() && newData.child('senderUid').val() == auth.uid && ((${tourist} && newData.child('senderRole').val() == 'tourist' && newData.child('senderName').val() == ${sessionNode}.child('displayName').val()) || (${operational} && newData.child('senderRole').val() == ${node('auth.uid')}.child('role').val() && newData.child('senderName').val() == ${node('auth.uid')}.child('displayName').val())))`,
  validNewTouristSession: (uid) =>
    `(newData.exists() && newData.child('uid').val() == ${uid} && newData.child('uid').val() == auth.uid && newData.child('revoked').val() == false && newData.child('accessCode').isString() && newData.child('accessCode').val().matches(/^\\d{6}$/) && root.child('tourCodes').child(newData.child('accessCode').val()).child('tourId').val() == newData.child('tourId').val() && root.child('tourCodes').child(newData.child('accessCode').val()).child('active').val() == true && root.child('tourCodes').child(newData.child('accessCode').val()).child('expiresAt').val() > now && root.child('tours').child(newData.child('tourId').val()).child('status').val() == 'active' && root.child('tours').child(newData.child('tourId').val()).child('allowJoin').val() == true && root.child('tours').child(newData.child('tourId').val()).child('joinExpiresAt').val() > now && newData.child('issuedAt').isNumber() && newData.child('issuedAt').val() <= now + 5000 && newData.child('expiresAt').isNumber() && newData.child('expiresAt').val() > now && newData.child('expiresAt').val() <= now + 28800000 && newData.child('expiresAt').val() <= root.child('tours').child(newData.child('tourId').val()).child('endAt').val() + 1800000)`,
  validOwnParticipant: (tourId, uid) =>
    `(newData.exists() && newData.child('uid').val() == ${uid} && newData.child('uid').val() == auth.uid && newData.child('tourId').val() == ${tourId} && newData.child('displayName').val() == ${sessionNode}.child('displayName').val() && ${ownSession.replaceAll('{{tourId}}', tourId)} && newData.child('joinedAt').isNumber() && newData.child('expiresAt').val() == ${sessionNode}.child('expiresAt').val())`,
  validParticipantCountChange: (tourId) =>
    `((${admin}) || (${tourist} && ${sessionNode}.child('tourId').val() == ${tourId} && newData.isNumber() && data.isNumber() && newData.val() >= 0 && (newData.val() == data.val() + 1 || newData.val() == data.val() - 1)))`,
  canManageJoinCode: () =>
    `(${admin} || (newData.exists() && root.child('tours').child(newData.child('tourId').val()).child('guideId').val() == auth.uid && ${node('auth.uid')}.child('role').val() == 'guide' && ${node('auth.uid')}.child('active').val() == true && root.child('tours').child(newData.child('tourId').val()).child('status').val() == 'active'))`,
  validNewSos: (tourId, alertId) =>
    `(newData.exists() && newData.child('id').val() == ${alertId} && newData.child('tourId').val() == ${tourId} && newData.child('sessionUid').val() == auth.uid && newData.child('touristName').val() == ${sessionNode}.child('displayName').val() && newData.child('status').val() == 'pending' && newData.child('assignedTo').val() == null && newData.child('hasLocation').isBoolean() && (newData.child('hasLocation').val() == false || (newData.child('lat').isNumber() && newData.child('lat').val() >= -90 && newData.child('lat').val() <= 90 && newData.child('lng').isNumber() && newData.child('lng').val() >= -180 && newData.child('lng').val() <= 180 && newData.child('accuracy').isNumber() && newData.child('accuracy').val() >= 0 && newData.child('accuracy').val() <= 100000)) && newData.child('message').isString() && newData.child('message').val().length <= 280 && newData.child('createdAt').isNumber() && newData.child('createdAt').val() <= now + 60000 && now - newData.child('createdAt').val() <= 86400000 && newData.child('receivedAt').val() == now && newData.child('updatedAt').val() == now)`,
  validAlertUpdate: (tourId) =>
    `(data.exists() && newData.exists() && newData.child('id').val() == data.child('id').val() && newData.child('tourId').val() == ${tourId} && newData.child('sessionUid').val() == data.child('sessionUid').val() && newData.child('touristName').val() == data.child('touristName').val() && newData.child('createdAt').val() == data.child('createdAt').val() && newData.child('receivedAt').val() == data.child('receivedAt').val() && newData.child('hasLocation').val() == data.child('hasLocation').val() && newData.child('lat').val() == data.child('lat').val() && newData.child('lng').val() == data.child('lng').val() && newData.child('accuracy').val() == data.child('accuracy').val() && newData.child('message').val() == data.child('message').val() && newData.child('history').exists() && newData.child('updatedAt').isNumber() && newData.child('updatedAt').val() >= data.child('updatedAt').val() && newData.child('updatedAt').val() <= now + 60000 && newData.child('status').val().matches(/^(pending|received|attending|resolved|cancelled)$/) && ((data.child('status').val() == 'pending' || data.child('status').val() == 'received') || (data.child('status').val() == 'attending' && newData.child('status').val() != 'pending')) && ((${admin} && newData.child('status').val() != 'pending') || (${simpleGuide(tourId)} && newData.child('status').val() == 'received' && data.child('status').val() != 'attending' && newData.child('assignedTo').val() == data.child('assignedTo').val()) || (${simpleStaff(tourId)} && ((newData.child('status').val() == 'attending' && (data.child('status').val() == 'pending' || data.child('status').val() == 'received') && newData.child('assignedTo').val() == auth.uid) || (data.child('status').val() == 'attending' && data.child('assignedTo').val() == auth.uid && newData.child('assignedTo').val() == auth.uid && (newData.child('status').val() == 'attending' || newData.child('status').val() == 'resolved'))))) )`
};

helpers.validNewTouristSession = (uid) => `(newData.exists() && newData.child('uid').val() == ${uid} && newData.child('uid').val() == auth.uid && newData.child('revoked').val() == false && newData.child('accessCode').isString() && newData.child('accessCode').val().matches(/^\\d{6}$/) && root.child('tourCodes').child(newData.child('accessCode').val()).child('tourId').val() == newData.child('tourId').val() && root.child('tourCodes').child(newData.child('accessCode').val()).child('active').val() == true && root.child('tourCodes').child(newData.child('accessCode').val()).child('expiresAt').val() > now && root.child('tours').child(newData.child('tourId').val()).child('status').val() == 'active' && root.child('tours').child(newData.child('tourId').val()).child('allowJoin').val() == true && root.child('tours').child(newData.child('tourId').val()).child('joinExpiresAt').val() > now && newData.child('issuedAt').isNumber() && newData.child('expiresAt').isNumber() && newData.child('expiresAt').val() > now && newData.child('expiresAt').val() <= now + 28800000 && newData.child('expiresAt').val() <= root.child('tours').child(newData.child('tourId').val()).child('endAt').val() + 1800000)`;

function expand(expression, depth = 0) {
  if (depth > 12) throw new Error(`Expansión demasiado profunda: ${expression.slice(0, 100)}`);
  const pattern = new RegExp(`\\b(${Object.keys(helpers).join('|')})\\(([^()]*)\\)`, 'g');
  let changed = false;
  const next = expression.replace(pattern, (_match, name, rawArgs) => {
    changed = true;
    const args = rawArgs.trim() ? rawArgs.split(',').map((value) => value.trim()) : [];
    return helpers[name](...args);
  });
  return changed ? expand(next, depth + 1) : next;
}

function compile(value) {
  if (typeof value === 'string') return expand(value);
  if (Array.isArray(value)) return value.map(compile);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, compile(child)]));
}

const source = JSON.parse(await readFile(sourcePath, 'utf8'));
const compiled = { rules: compile(source.rules) };
const serialized = JSON.stringify(compiled, null, 2);
const leftover = serialized.match(/\b(?:isAdmin|isTourist|isOperational|tourIsActive|isAssignedGuide|isAssignedStaff|canMonitorTour|ownSessionMatches|ownSessionCanReport|canReadTour|canTouristReadLocation|validGuidePresence|canReadMessages|canSendMessage|validMessage|validNewTouristSession|validOwnParticipant|validParticipantCountChange|canManageJoinCode|validNewSos|validAlertUpdate)\(/);
if (leftover) throw new Error(`La regla generada contiene una macro sin expandir: ${leftover[0]}`);
await writeFile(outputPath, `${serialized}\n`, 'utf8');
console.log(`Reglas compiladas: ${Object.keys(compiled.rules).length} nodos raíz → database.rules.json`);
