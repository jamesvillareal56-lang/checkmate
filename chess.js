// The rules of chess: every legal move (castling, en passant and promotion too),
// check, checkmate and stalemate, and a small computer player.
// Squares are numbered 0–63 from a8 to h1. Pieces are strings like 'wK' or 'bP'.

const Chess = (() => {
  const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const STRAIGHTS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const RAYS = { B: DIAGONALS, R: STRAIGHTS, Q: [...DIAGONALS, ...STRAIGHTS] };

  const row = sq => sq >> 3;
  const col = sq => sq & 7;
  const at = (r, c) => (r >= 0 && r < 8 && c >= 0 && c < 8 ? r * 8 + c : -1);
  const other = color => (color === 'w' ? 'b' : 'w');
  const name = sq => 'abcdefgh'[col(sq)] + (8 - row(sq));

  function newGame () {
    const board = Array(64).fill(null);
    [...'RNBQKBNR'].forEach((type, c) => {
      board[c] = 'b' + type;
      board[8 + c] = 'bP';
      board[48 + c] = 'wP';
      board[56 + c] = 'w' + type;
    });
    return { board, turn: 'w', castling: 'KQkq', enPassant: -1 };
  }

  // Can a piece of this color move to the square next turn?
  function attacked (board, sq, by) {
    const r = row(sq);
    const c = col(sq);
    const pawnRow = by === 'w' ? r + 1 : r - 1;
    if (board[at(pawnRow, c - 1)] === by + 'P' || board[at(pawnRow, c + 1)] === by + 'P') return true;
    if (JUMPS.some(([dr, dc]) => board[at(r + dr, c + dc)] === by + 'N')) return true;
    if (RAYS.Q.some(([dr, dc]) => board[at(r + dr, c + dc)] === by + 'K')) return true;
    return RAYS.Q.some(([dr, dc]) => {
      const slider = dr && dc ? 'B' : 'R';
      for (let i = 1; ; i++) {
        const piece = board[at(r + dr * i, c + dc * i)];
        if (piece === undefined) return false;
        if (piece) return piece[0] === by && (piece[1] === slider || piece[1] === 'Q');
      }
    });
  }

  // Every move by the rules of each piece, before checking the king is safe
  function pseudoMoves (game, color = game.turn) {
    const { board } = game;
    const moves = [];
    const add = (from, to, extra) => moves.push({ from, to, piece: board[from], captured: board[to], ...extra });
    const enemy = to => board[to] && board[to][0] !== color;

    board.forEach((piece, from) => {
      if (!piece || piece[0] !== color) return;
      const type = piece[1];
      const r = row(from);
      const c = col(from);

      if (type === 'P') {
        const ahead = color === 'w' ? -1 : 1;
        const pawnTo = to => {
          if (row(to) === 0 || row(to) === 7) for (const promotion of 'QRBN') add(from, to, { promotion });
          else add(from, to);
        };
        const one = at(r + ahead, c);
        if (!board[one]) {
          pawnTo(one);
          const two = at(r + 2 * ahead, c);
          if (r === (color === 'w' ? 6 : 1) && !board[two]) add(from, two, { double: true });
        }
        for (const to of [at(r + ahead, c - 1), at(r + ahead, c + 1)]) {
          if (to < 0) continue;
          if (enemy(to)) pawnTo(to);
          else if (to === game.enPassant) add(from, to, { captured: other(color) + 'P', enPassant: true });
        }
      } else if (type === 'N' || type === 'K') {
        for (const [dr, dc] of type === 'N' ? JUMPS : RAYS.Q) {
          const to = at(r + dr, c + dc);
          if (to >= 0 && (!board[to] || enemy(to))) add(from, to);
        }
      } else {
        for (const [dr, dc] of RAYS[type]) {
          for (let i = 1; ; i++) {
            const to = at(r + dr * i, c + dc * i);
            if (to < 0 || (board[to] && !enemy(to))) break;
            add(from, to);
            if (board[to]) break;
          }
        }
      }
    });

    // Castling: neither the king nor the rook has moved, the squares between are
    // empty, and the king isn't in check and doesn't cross an attacked square
    const home = color === 'w' ? 60 : 4;
    const kingSide = game.castling.includes(color === 'w' ? 'K' : 'k');
    const queenSide = game.castling.includes(color === 'w' ? 'Q' : 'q');
    const safe = sq => !attacked(board, sq, other(color));
    if (board[home] === color + 'K' && safe(home)) {
      if (kingSide && board[home + 3] === color + 'R' && !board[home + 1] && !board[home + 2] && safe(home + 1)) {
        add(home, home + 2, { castle: [home + 3, home + 1] });
      }
      if (queenSide && board[home - 4] === color + 'R' && !board[home - 1] && !board[home - 2] && !board[home - 3] && safe(home - 1)) {
        add(home, home - 2, { castle: [home - 4, home - 1] });
      }
    }
    return moves;
  }

  // The position after a move
  function play (game, move) {
    const board = game.board.slice();
    const { from, to, piece } = move;
    board[to] = move.promotion ? piece[0] + move.promotion : piece;
    board[from] = null;
    if (move.enPassant) board[to + (piece[0] === 'w' ? 8 : -8)] = null;
    if (move.castle) {
      const [rookFrom, rookTo] = move.castle;
      board[rookTo] = board[rookFrom];
      board[rookFrom] = null;
    }
    // Moving a king or a rook, or taking a rook, ends that castling for good
    const lost = { 60: /[KQ]/g, 4: /[kq]/g, 63: /K/g, 56: /Q/g, 7: /k/g, 0: /q/g };
    let castling = game.castling;
    for (const sq of [from, to]) if (lost[sq]) castling = castling.replace(lost[sq], '');
    return { board, turn: other(game.turn), castling, enPassant: move.double ? (from + to) / 2 : -1 };
  }

  function inCheck (game, color = game.turn) {
    return attacked(game.board, game.board.indexOf(color + 'K'), other(color));
  }

  function legalMoves (game) {
    return pseudoMoves(game).filter(move => !inCheck(play(game, move), game.turn));
  }

  // 'play', 'checkmate', 'stalemate', or 'draw' when neither side can mate
  function status (game) {
    if (!legalMoves(game).length) return inCheck(game) ? 'checkmate' : 'stalemate';
    const left = game.board.filter(piece => piece && piece[1] !== 'K');
    if (!left.length || (left.length === 1 && 'BN'.includes(left[0][1]))) return 'draw';
    return 'play';
  }

  // The move as it's written down: "e4", "Nxf3", "O-O", "e8=Q#"
  function notation (game, move) {
    const type = move.piece[1];
    const takes = move.captured ? 'x' : '';
    let text;
    if (move.castle) {
      text = col(move.to) === 6 ? 'O-O' : 'O-O-O';
    } else if (type === 'P') {
      text = (takes && name(move.from)[0]) + takes + name(move.to) + (move.promotion ? '=' + move.promotion : '');
    } else {
      // Another piece of the same kind could go there too: say which one moved
      const rivals = legalMoves(game).filter(m => m.piece === move.piece && m.to === move.to && m.from !== move.from);
      let from = '';
      if (rivals.length) {
        if (!rivals.some(m => col(m.from) === col(move.from))) from = name(move.from)[0];
        else if (!rivals.some(m => row(m.from) === row(move.from))) from = name(move.from)[1];
        else from = name(move.from);
      }
      text = type + from + takes + name(move.to);
    }
    const next = play(game, move);
    if (inCheck(next)) text += legalMoves(next).length ? '+' : '#';
    return text;
  }

  // ── The computer: looks three moves ahead, then follows the captures through ──

  const VALUE = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 20000 };
  const MATE = 100000;

  // Good for the side to move: material, and pieces toward the middle
  function evaluate (game) {
    let score = 0;
    game.board.forEach((piece, sq) => {
      if (!piece) return;
      const type = piece[1];
      const middle = 3.5 - Math.max(Math.abs(3.5 - row(sq)), Math.abs(3.5 - col(sq)));
      let value = type === 'K' ? 0 : VALUE[type];
      if (type === 'P') value += (piece[0] === 'w' ? 6 - row(sq) : row(sq) - 1) * 6 + middle * 4;
      if (type === 'N' || type === 'B') value += middle * 10;
      score += piece[0] === game.turn ? value : -value;
    });
    return score;
  }

  // Captures of big pieces by small ones first, so the search cuts sooner
  const order = moves => moves.sort((a, b) => gain(b) - gain(a));
  const gain = move => (move.captured ? VALUE[move.captured[1]] * 10 - VALUE[move.piece[1]] / 100 : 0) + (move.promotion === 'Q' ? 800 : 0);

  function search (game, depth, alpha, beta) {
    if (depth === 0) return captures(game, alpha, beta, 4);
    const moves = order(legalMoves(game));
    if (!moves.length) return inCheck(game) ? -MATE - depth : 0;
    for (const move of moves) {
      const score = -search(play(game, move), depth - 1, -beta, -alpha);
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  // Only captures, until the trades are over
  function captures (game, alpha, beta, depth) {
    const standing = evaluate(game);
    if (standing >= beta || depth === 0) return standing;
    if (standing > alpha) alpha = standing;
    for (const move of order(pseudoMoves(game).filter(m => m.captured))) {
      if (move.captured[1] === 'K') return MATE; // the last move left its king in check
      const score = -captures(play(game, move), -beta, -alpha, depth - 1);
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function bestMove (game, depth = 3) {
    const moves = legalMoves(game).sort(() => Math.random() - 0.5); // vary the games
    let best = null;
    let alpha = -Infinity;
    for (const move of order(moves)) {
      const score = -search(play(game, move), depth - 1, -Infinity, -alpha);
      if (score > alpha || !best) {
        alpha = score;
        best = move;
      }
    }
    return best;
  }

  return { newGame, legalMoves, play, inCheck, status, notation, bestMove, name };
})();
