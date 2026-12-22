export const HOW_TO_PLAY: { title: string; text: string }[] = [
  { title: 'Game modes', text: 'Classic: the original starting position. Freestyle: build any starting position (any squares, any number of pieces up to the army limits, one King each on the King Road), choose who moves first, and play a normal match. Sandbox: experiment. Play real legal moves, or switch to Reposition to move, add or remove pieces without making a game move. Undo and redo are available.' },
  { title: 'Playing', text: 'Two players share this device. White moves first and each turn you move one piece. Tap one of your pieces, then tap a marked square.' },
  { title: 'What the marks mean', text: 'Yellow dot: a move. Red ring: a capture or King Smash. Blue dashed ring: a Dog or Lion spray (tap the end of the Pawn line). Purple dashed ring: Horse teleport. Green ring: stack Pawns (a lion badge means three Pawns become a Lion).' },
  { title: 'How to win', text: 'Get your King to the black Throne at F6, or capture the enemy King.' },
  { title: 'King charges', text: 'The number on each King is its charge. Your King can only move when it has a charge. See Game rules for the full King rules.' },
];

export const RULES: { title: string; text: string }[] = [
  { title: 'Goal and turns', text: 'Reach the Throne (F6) with your King, or capture the enemy King. White moves first. Each turn you move one piece. Every piece captures by moving onto the enemy square, so its attack range is its move range.' },
  { title: 'The King Road', text: 'Pieces other than the King may stand on the grey road and block it. A piece standing on the road cannot move to another road square: it must first leave the road (to either side), and it may come back onto any road square its movement reaches. Because the King is always on the road, a piece standing on the road can never capture the King. The King can only be captured by a piece attacking from outside the road. These limits do not apply to the King himself.' },
  { title: 'King', text: 'Moves only forward along the grey King Road. It starts with 1 charge and only begins charging after its first move. Each turn you move another piece adds 1 charge. Moving the King spends all charges. It can dash up to its charges in one move, cannot move two turns in a row, cannot enter attacked squares, and cannot pass blockers. King Smash: with 3 or more charges it kills an adjacent enemy blocker and takes its square.' },
  { title: 'Pawn', text: 'One square forward or back, or one or two squares diagonally in any direction. The two-square move cannot pass over a piece. A Pawn can land on a friendly Pawn to stack. The third Pawn on a square turns all three into a Lion. A stack of 2 cannot move.' },
  { title: 'Rabbit', text: 'Moves like a Rook. It cannot jump.' },
  { title: 'Deer', text: 'Exactly 3 squares diagonally, in any diagonal direction. It cannot jump.' },
  { title: 'Cheetah', text: 'Moves like a Knight and can jump.' },
  { title: 'Horse', text: 'Moves and captures on 7 squares of the second ring, facing the enemy. It cannot jump. At the far end it may choose to teleport to its own side on the same column.' },
  { title: 'Bear', text: 'Moves and captures on 5 fixed squares in front of it and to one side. It can jump. Brown\u2019s pattern is rotated 180 degrees.' },
  { title: 'Dog', text: 'Moves one square forward and captures only Pawns. Diagonal spray: with an enemy Pawn directly in front and a diagonal line of Pawns behind it, the Dog kills the whole line and lands on the last Pawn\u2019s square.' },
  { title: 'Lion', text: 'Moves like a Rook, and also onto the second ring around it (no corners). The only piece that can kill an Elephant. It has the same spray as the Dog.' },
  { title: 'Elephant', text: 'Cannot capture. Moves one square in any direction. Enemy pieces cannot enter the 8 squares around it, so it protects friendly pieces there. Only a Lion can kill it.' },
];
