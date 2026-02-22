// script.js

// تابع shuffle
function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

let cardIdCounter = 0;
function generateCardId() {
    return cardIdCounter++;
}

// ────────────────────────────────────────────────
// کلاس مدیریت شبکه (PeerJS)
class NetworkManager {
    constructor() {
        this.peer = null;
        this.conn = null;
        this.isHost = false;
        this.connected = false;
        this.onDataCallback = null;
        this.onConnectCallback = null;
        this.onDisconnectCallback = null;
    }

    createRoom() {
        this.isHost = true;
        this.peer = new Peer();
        this.peer.on('open', (id) => {
            document.getElementById('room-id').textContent = id;
            document.getElementById('room-id-display').style.display = 'block';
            document.getElementById('connection-status').textContent = 'در انتظار بازیکن...';
        });

        this.peer.on('connection', (conn) => {
            if (this.conn) { conn.close(); return; }
            this.setupConnection(conn);
        });

        this.peer.on('error', (err) => {
            console.error('خطای Peer:', err);
            document.getElementById('connection-status').textContent = 'خطا: ' + err.type;
        });
    }

    joinRoom(roomId) {
        this.isHost = false;
        this.peer = new Peer();
        this.peer.on('open', () => {
            const conn = this.peer.connect(roomId);
            this.setupConnection(conn);
        });
    }

    setupConnection(conn) {
        this.conn = conn;
        conn.on('open', () => {
            this.connected = true;
            document.getElementById('connection-status').textContent = 'متصل';
            if (this.onConnectCallback) this.onConnectCallback();
        });

        conn.on('data', (data) => {
            try {
                const parsed = JSON.parse(data);
                if (this.onDataCallback) this.onDataCallback(parsed);
            } catch (e) {
                console.error('داده نامعتبر:', e);
            }
        });

        conn.on('close', () => {
            this.connected = false;
            document.getElementById('connection-status').textContent = 'قطع شد';
            if (this.onDisconnectCallback) this.onDisconnectCallback();
        });
    }

    send(data) {
        if (this.connected && this.conn) {
            this.conn.send(JSON.stringify(data));
        }
    }

    onData(cb) { this.onDataCallback = cb; }
    onConnect(cb) { this.onConnectCallback = cb; }
    onDisconnect(cb) { this.onDisconnectCallback = cb; }
}

// ────────────────────────────────────────────────
// کلاس وضعیت بازی
class GameState {
    constructor(isHost) {
        this.isHost = isHost;
        this.myRole = isHost ? 'player1' : 'player2';
        this.otherRole = isHost ? 'player2' : 'player1';
        this.player1HP = 100;
        this.player2HP = 100;
        this.player1Shield = false;
        this.player2Shield = false;
        this.currentTurn = 'player1';
        this.myDeck = [];
        this.myHand = [];
        this.playedThisTurn = false;
        this.gameOver = false;
        this.generateDeck();
        this.shuffleDeck();
        this.drawCards(5);
    }

    generateDeck() {
        this.myDeck = [];
        for (let i = 0; i < 10; i++) this.myDeck.push({id: generateCardId(), type: 'attack',  value: Math.floor(Math.random()*11)+10});
        for (let i = 0; i < 5;  i++) this.myDeck.push({id: generateCardId(), type: 'heal',    value: Math.floor(Math.random()*11)+10});
        for (let i = 0; i < 3;  i++) this.myDeck.push({id: generateCardId(), type: 'shield'});
        for (let i = 0; i < 2;  i++) this.myDeck.push({id: generateCardId(), type: 'special', value: Math.floor(Math.random()*11)+10});
    }

    shuffleDeck() { shuffle(this.myDeck); }

    drawCards(n) {
        for (let i = 0; i < n; i++) {
            if (this.myDeck.length > 0) this.myHand.push(this.myDeck.pop());
        }
    }

    isMyTurn() {
        return this.currentTurn === this.myRole && !this.gameOver;
    }

    playCard(index) {
        if (!this.isMyTurn() || this.playedThisTurn) return {success: false};

        const card = this.myHand[index];
        if (!card) return {success: false};

        let logMessage = '';
        switch (card.type) {
            case 'attack':
            case 'special':
                let dmg = card.type === 'special' ? card.value * 2 : card.value;
                const targetShield = this.getShield(this.otherRole);
                if (targetShield) {
                    dmg = Math.floor(dmg / 2);
                    this.setShield(this.otherRole, false);
                }
                this.setHP(this.otherRole, this.getHP(this.otherRole) - dmg);
                logMessage = `حمله ${card.type === 'special' ? 'ویژه ' : ''}${dmg} آسیب`;
                break;
            case 'heal':
                this.setHP(this.myRole, this.getHP(this.myRole) + card.value);
                logMessage = `شفا ${card.value}`;
                break;
            case 'shield':
                this.setShield(this.myRole, true);
                logMessage = `سپر فعال شد`;
                break;
        }

        this.myHand.splice(index, 1);
        this.playedThisTurn = true;

        this.checkWin();

        return {success: true, action: {type: 'play', card}, log: logMessage};
    }

    endTurn() {
        if (!this.playedThisTurn) return;
        this.drawCards(1);
        this.currentTurn = this.otherRole;
        this.playedThisTurn = false;
    }

    applyAction(action) {
        if (this.gameOver || this.currentTurn !== this.otherRole) return null;

        const card = action.card;
        let log = 'حریف ';

        switch (card.type) {
            case 'attack':
            case 'special':
                let dmg = card.type === 'special' ? card.value * 2 : card.value;
                const myShield = this.getShield(this.myRole);
                if (myShield) {
                    dmg = Math.floor(dmg / 2);
                    this.setShield(this.myRole, false);
                }
                this.setHP(this.myRole, this.getHP(this.myRole) - dmg);
                log += `حمله ${card.type === 'special' ? 'ویژه ' : ''}${dmg} آسیب زد`;
                break;
            case 'heal':
                this.setHP(this.otherRole, this.getHP(this.otherRole) + card.value);
                log += `شفا ${card.value} کرد`;
                break;
            case 'shield':
                this.setShield(this.otherRole, true);
                log += `سپر فعال کرد`;
                break;
        }

        this.currentTurn = this.myRole;
        this.checkWin();
        return log;
    }

    getHP(role)     { return role === 'player1' ? this.player1HP : this.player2HP; }
    setHP(role, v)  { if (role==='player1') this.player1HP = Math.max(0,Math.min(100,v)); else this.player2HP = Math.max(0,Math.min(100,v)); }
    getShield(role) { return role === 'player1' ? this.player1Shield : this.player2Shield; }
    setShield(role, v) { if (role==='player1') this.player1Shield = v; else this.player2Shield = v; }

    checkWin() {
        if (this.getHP(this.otherRole) <= 0) { this.gameOver = true; return 'win'; }
        if (this.getHP(this.myRole)   <= 0) { this.gameOver = true; return 'lose'; }
        return null;
    }

    reset() {
        this.player1HP = 100; this.player2HP = 100;
        this.player1Shield = false; this.player2Shield = false;
        this.currentTurn = 'player1';
        this.myDeck = []; this.myHand = [];
        this.playedThisTurn = false;
        this.gameOver = false;
        this.generateDeck();
        this.shuffleDeck();
        this.drawCards(5);
    }
}

// ────────────────────────────────────────────────
// صداها (فایل‌ها رو در پوشه sounds بگذار)
const sounds = {
    attack:  new Audio('sounds/attack.mp3'),
    heal:    new Audio('sounds/heal.mp3'),
    shield:  new Audio('sounds/shield.mp3'),
    special: new Audio('sounds/special.mp3')
};
Object.values(sounds).forEach(s => { s.volume = 0.55; s.preload = 'auto'; });

// ────────────────────────────────────────────────
// کلاس رابط کاربری
class UIManager {
    constructor(gameState, networkManager) {
        this.gameState = gameState;
        this.network = networkManager;
        this.logElement = document.getElementById('game-log');
        this.initEvents();
    }

    initEvents() {
        document.getElementById('create-room').onclick = () => this.network.createRoom();
        document.getElementById('join-button').onclick = () => {
            const id = document.getElementById('join-id').value.trim();
            if (id) this.network.joinRoom(id);
        };

        document.getElementById('end-turn').onclick = () => {
            if (this.gameState.isMyTurn() && this.gameState.playedThisTurn) {
                this.network.send({type: 'endTurn'});
                this.gameState.endTurn();
                this.updateUI();
                this.addLog('نوبتت رو تموم کردی');
            }
        };

        document.getElementById('restart').onclick = () => {
            this.network.send({type: 'restart'});
            this.restartGame();
        };

        // کلیک روی کارت‌ها (رفع باگ با closest)
        document.getElementById('cards').addEventListener('click', (e) => {
            const cardEl = e.target.closest('.card');
            if (!cardEl) return;

            const index = parseInt(cardEl.dataset.index);
            if (isNaN(index)) return;

            if (this.gameState.isMyTurn() && !this.gameState.playedThisTurn && !this.gameState.gameOver) {
                const result = this.gameState.playCard(index);
                if (result.success) {
                    const cardType = this.gameState.myHand[index]?.type; // قبل از splice

                    // انیمیشن
                    cardEl.dataset.type = cardType;
                    cardEl.classList.add('playing');

                    // صدا
                    if (sounds[cardType]) {
                        sounds[cardType].currentTime = 0;
                        sounds[cardType].play().catch(()=>{});
                    }

                    // ارسال به حریف
                    this.network.send({type: 'action', action: result.action});
                    this.addLog(result.log);

                    // حذف کارت بعد انیمیشن و بروزرسانی
                    setTimeout(() => {
                        this.updateUI();
                    }, 850);
                }
            }
        });
    }

    startGame() {
        document.getElementById('connection-panel').style.display = 'none';
        document.getElementById('game-panel').style.display = 'block';
        this.updateUI();
    }

    updateUI() {
        const myHP   = this.gameState.getHP(this.gameState.myRole);
        const oppHP  = this.gameState.getHP(this.gameState.otherRole);

        document.getElementById('my-hp').textContent     = `جان: ${myHP}/100`;
        document.getElementById('opp-hp').textContent    = `جان: ${oppHP}/100`;
        document.getElementById('my-hp-bar').style.width  = `${myHP}%`;
        document.getElementById('opp-hp-bar').style.width = `${oppHP}%`;

        document.getElementById('my-shield').textContent  = `سپر: ${this.gameState.getShield(this.gameState.myRole)  ? 'روشن' : 'خاموش'}`;
        document.getElementById('opp-shield').textContent = `سپر: ${this.gameState.getShield(this.gameState.otherRole)? 'روشن' : 'خاموش'}`;

        document.getElementById('turn-indicator').textContent = this.gameState.isMyTurn() ? 'نوبت تو' : 'نوبت حریف';
        document.getElementById('turn-indicator').style.color = this.gameState.isMyTurn() ? '#00ff88' : '#ff5555';

        // کارت‌ها
        const cardsDiv = document.getElementById('cards');
        cardsDiv.innerHTML = '';
        this.gameState.myHand.forEach((card, i) => {
            const cardEl = document.createElement('div');
            cardEl.className = 'card';
            cardEl.dataset.index = i;

            let imgSrc = '';
            switch(card.type){
                case 'attack':  imgSrc = 'images/attack.png'; break;
                case 'heal':    imgSrc = 'images/heal.png';   break;
                case 'shield':  imgSrc = 'images/shield.png'; break;
                case 'special': imgSrc = 'images/special.png';break;
            }

            let desc = card.type.charAt(0).toUpperCase() + card.type.slice(1);
            if (card.value) desc += ` ${card.value}`;

            cardEl.innerHTML = `
                ${imgSrc ? `<img src="${imgSrc}" alt="${card.type}">` : ''}
                <p>${desc}</p>
            `;

            // غیرفعال کردن کارت‌ها اگر نباید کلیک بشه
            if (!this.gameState.isMyTurn() || this.gameState.playedThisTurn || this.gameState.gameOver) {
                cardEl.classList.add('disabled');
            }

            cardsDiv.appendChild(cardEl);
        });

        // دکمه پایان نوبت
        document.getElementById('end-turn').disabled = !this.gameState.isMyTurn() || !this.gameState.playedThisTurn || this.gameState.gameOver;

        // پایان بازی
        const result = this.gameState.checkWin();
        if (this.gameState.gameOver) {
            document.getElementById('win-lose-message').textContent = result === 'win' ? 'بردی!' : 'باختی!';
            document.getElementById('win-lose-overlay').style.display = 'flex';
        }
    }

    addLog(msg) {
        const p = document.createElement('p');
        p.textContent = msg;
        this.logElement.appendChild(p);
        this.logElement.scrollTop = this.logElement.scrollHeight;
    }

    restartGame() {
        this.gameState.reset();
        document.getElementById('win-lose-overlay').style.display = 'none';
        this.logElement.innerHTML = '';
        this.updateUI();
    }
}

// ────────────────────────────────────────────────
// راه‌اندازی اصلی
const network = new NetworkManager();
const game    = new GameState(false); // موقت – بعداً درست می‌شه
const ui      = new UIManager(game, network);

network.onConnect(() => {
    game.isHost = network.isHost;
    game.myRole = network.isHost ? 'player1' : 'player2';
    game.otherRole = network.isHost ? 'player2' : 'player1';
    game.reset(); // ریست برای هماهنگی نقش‌ها
    ui.startGame();
});

network.onData((data) => {
    switch (data.type) {
        case 'action':
            const oppLog = game.applyAction(data.action);
            if (oppLog) {
                ui.addLog(oppLog);
                ui.updateUI();
            }
            break;
        case 'endTurn':
            if (game.currentTurn === game.otherRole) {
                game.drawCards(1);
                game.currentTurn = game.myRole;
                ui.addLog('حریف نوبتش رو تموم کرد');
                ui.updateUI();
            }
            break;
        case 'restart':
            ui.restartGame();
            break;
    }
});

network.onDisconnect(() => {
    document.getElementById('connection-panel').style.display = 'block';
    document.getElementById('game-panel').style.display = 'none';
});