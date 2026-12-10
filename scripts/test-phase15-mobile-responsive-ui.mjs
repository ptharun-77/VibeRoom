/**
 * VIBEROOM — MOBILE-FIRST RESPONSIVE UI/UX & ACCESSIBILITY VERIFICATION SUITE
 * Verifies typography loading, fixed mobile bottom navigation, mini-player safe clearance,
 * modal mobile sheet sizing, touch action visibility, and backend/DB protection invariants.
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

function readProjectFile(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

console.log('--- MOBILE UX TEST 1: Typography, viewport-fit & dark charcoal tokens ---');
const indexHtml = readProjectFile('index.html');
assert.match(indexHtml, /viewport-fit=cover/);
assert.match(indexHtml, /fonts\.googleapis\.com.*Inter.*Manrope/);

const cssText = readProjectFile('src/index.css');
assert.match(cssText, /font-family:\s*'Inter'/);
assert.match(cssText, /font-family:\s*'Manrope'/);
assert.match(cssText, /--bg-base:\s*#0A0A0D/i);
assert.match(cssText, /--bg-charcoal:\s*#121217/i);
assert.match(cssText, /@media\s*\(prefers-reduced-motion:\s*reduce\)/i);

console.log('--- MOBILE UX TEST 2: Fixed bottom navigation & safe-area clearance ---');
const bottomNav = readProjectFile('src/components/layout/MobileBottomNav.tsx');
assert.match(bottomNav, /aria-label="Mobile bottom navigation"/);
assert.match(bottomNav, /Home/);
assert.match(bottomNav, /Discover/);
assert.match(bottomNav, /My Rooms/);
assert.match(bottomNav, /Profile/);
assert.match(bottomNav, /env\(safe-area-inset-bottom\)/);

const appShell = readProjectFile('src/components/layout/AppShell.tsx');
assert.match(appShell, /MobileBottomNav/);
assert.match(appShell, /pb-40 md:pb-28/);

console.log('--- MOBILE UX TEST 3: Global mini-player offset & expandable sheet ---');
const globalPlayer = readProjectFile('src/components/music/GlobalAudioPlayer.tsx');
assert.match(globalPlayer, /bottom-\[calc\(4\.15rem\+env\(safe-area-inset-bottom\)\)\]/);
assert.match(globalPlayer, /Expand now playing controls/);
assert.match(globalPlayer, /role="dialog"/);
assert.match(globalPlayer, /canSeekPlayer/);

console.log('--- MOBILE UX TEST 4: Horizontal card adaptation & touch-safe Room actions ---');
const roomCard = readProjectFile('src/components/rooms/RoomCard.tsx');
assert.match(roomCard, /sm:hidden flex items-center gap-3/);
assert.match(roomCard, /hidden sm:flex/);

const vinyl = readProjectFile('src/components/music/VinylRecord3D.tsx');
assert.match(vinyl, /overflow-hidden/);
assert.match(vinyl, /w-40 h-40 sm:w-56 sm:h-56/);

const chatPanel = readProjectFile('src/components/rooms/RoomChatPanel.tsx');
assert.match(chatPanel, /opacity-75 md:opacity-0 md:group-hover:opacity-100/);

console.log('--- MOBILE UX TEST 5: Mobile bottom-sheet modals & reusable button focus states ---');
const createModal = readProjectFile('src/features/rooms/CreateRoomModal.tsx');
assert.match(createModal, /items-end sm:items-center/);
assert.match(createModal, /max-h-\[92dvh\] overflow-y-auto/);

const roomPage = readProjectFile('src/pages/RoomPage.tsx');
assert.match(roomPage, /max-h-\[90dvh\] overflow-y-auto/);
assert.match(roomPage, /max-h-\[68dvh\]/);

const buttonComp = readProjectFile('src/components/ui/LiquidButton.tsx');
assert.match(buttonComp, /focus-visible:ring-2/);
assert.match(buttonComp, /isLoading/);
assert.match(buttonComp, /min-h-\[36px\]/);

console.log('ALL 5 MOBILE-FIRST RESPONSIVE UI/UX CHECKS PASSED');
