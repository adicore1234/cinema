const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);
const path = require('path');

// נתוני משתמשים בזיכרון
const users = {};

// רשימת שחקנים ממתינים למשחקי הוקי אוויר
let waitingPlayers = [];

// לובי הוקי אוויר
let airHockeyLobby = [];

// לובי מירוץ מכוניות
let racingLobby = [];

// הגשת קבצים סטטיים
app.use(express.static(__dirname));

// דף הבית
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Socket.IO
io.on('connection', (socket) => {
    console.log(`\x1b[32m✅ משתמש חדש התחבר: ${socket.id}\x1b[0m`);

    // הצטרפות לאולם
    socket.on('join', (data) => {
        users[socket.id] = {
            username: data.username,
            avatar: data.avatar || 'user',
            position: { x: 0, y: 1, z: 14 },
            sitting: false,
            joinTime: Date.now(),
            money: 0
        };
        
        console.log(`\x1b[36m🎬 ${data.username} (${data.avatar}) הצטרף לאולם\x1b[0m`);
        
        // עדכון מספר משתמשים לכולם
        io.emit('userCount', Object.keys(users).length);
        
        // שליחת רשימת משתמשים לכולם
        io.emit('users', users);
        
        // הודעת ברוכים הבאים בצ'אט
        io.emit('chat', {
            username: 'מערכת',
            message: `${data.username} הצטרף לאולם! 👋`
        });
    });

    // עדכון תנועה
    socket.on('move', (data) => {
        if (users[socket.id]) {
            users[socket.id].position = {
                x: data.x,
                y: data.y,
                z: data.z
            };
            users[socket.id].sitting = data.sitting || false;
            
            // שליחת עדכון לכולם
            io.emit('users', users);
        }
    });

    // הודעות צ'אט
    socket.on('chat', (data) => {
        const timestamp = new Date().toLocaleTimeString('he-IL');
        console.log(`\x1b[33m💬 [${timestamp}] ${data.username}: ${data.message}\x1b[0m`);
        
        // שליחת הודעה לכולם
        io.emit('chat', {
            username: data.username,
            message: data.message,
            timestamp
        });
    });

    // סנכרון וידאו
    socket.on('videoSync', (data) => {
        const username = users[socket.id]?.username || 'Unknown';
        console.log(`\x1b[35m🎥 ${username} ${data.action === 'play' ? 'הפעיל' : 'עצר'} את הסרט\x1b[0m`);
        
        // שליחת פקודת סנכרון לכולם חוץ מהשולח
        socket.broadcast.emit('videoSync', data);
    });

    // Ping-Pong למדידת Latency
    socket.on('ping', () => {
        socket.emit('pong');
        
        // עדכון ping במידע המשתמש
        if (users[socket.id]) {
            users[socket.id].ping = users[socket.id].lastPing || 0;
        }
    });

    // WebRTC Signaling
    socket.on('signal', (data) => {
        // העברת אות WebRTC למשתמש היעד
        io.to(data.to).emit('signal', {
            from: socket.id,
            type: data.type,
            offer: data.offer,
            answer: data.answer,
            candidate: data.candidate
        });
    });

    // רכישת חטיף
    socket.on('buySnack', (data) => {
        const username = users[socket.id]?.username;
        if (username) {
            console.log(`\x1b[93m🍿 ${username} רכש ${data.snack}\x1b[0m`);
        }
    });

    // משחק הוקי קרח
    socket.on('hockeyWin', (data) => {
        const username = users[socket.id]?.username;
        if (username && users[socket.id]) {
            users[socket.id].money += 50;
            console.log(`\x1b[92m🏒 ${username} זכה בהוקי קרח! +₪50 (סה"כ: ₪${users[socket.id].money})\x1b[0m`);
        }
    });

    socket.on('hockeyPlay', (data) => {
        const username = users[socket.id]?.username;
        if (username && users[socket.id]) {
            users[socket.id].money -= 10;
            console.log(`\x1b[93m🏒 ${username} משחק הוקי קרח - דמי השתתפות: ₪10\x1b[0m`);
        }
    });

    // מערכת לובי הוקי אוויר
    socket.on('joinLobby', (data) => {
        console.log(`\x1b[33m🔍 joinLobby - קיבלתי בקשה:`, data, '\x1b[0m');
        
        const playerData = {
            socketId: socket.id,
            username: data.username || users[socket.id]?.username || 'אורח',
            ping: users[socket.id]?.ping || 0
        };

        // הסרת שחקן קודם אם קיים
        airHockeyLobby = airHockeyLobby.filter(p => p.socketId !== socket.id);

        // הוספה ללובי
        airHockeyLobby.push(playerData);
        
        console.log(`\x1b[36m🎮 ${playerData.username} נכנס ללובי הוקי אוויר (${airHockeyLobby.length}/2)\x1b[0m`);
        console.log(`\x1b[35m📋 רשימת שחקנים בלובי:`, airHockeyLobby.map(p => p.username), '\x1b[0m');

        // שליחת עדכון לכל מי שבלובי (כולל השחקן שהרגע נכנס!)
        airHockeyLobby.forEach(player => {
            console.log(`\x1b[32m📤 שולח עדכון ל-${player.username} (${player.socketId})\x1b[0m`);
            io.to(player.socketId).emit('lobbyUpdate', airHockeyLobby);
        });
    });

    socket.on('leaveLobby', () => {
        const username = users[socket.id]?.username;
        airHockeyLobby = airHockeyLobby.filter(p => p.socketId !== socket.id);
        
        if (username) {
            console.log(`\x1b[33m👋 ${username} יצא מהלובי\x1b[0m`);
        }

        // עדכון שאר השחקנים
        airHockeyLobby.forEach(player => {
            io.to(player.socketId).emit('lobbyUpdate', airHockeyLobby);
        });
    });

    socket.on('startLobbyGame', () => {
        if (airHockeyLobby.length === 2) {
            console.log(`\x1b[32m✅ משחק מתחיל: ${airHockeyLobby[0].username} נגד ${airHockeyLobby[1].username}\x1b[0m`);

            // שליחת התחלת משחק לשני השחקנים
            io.to(airHockeyLobby[0].socketId).emit('gameStarting', {
                isPlayer2: false
            });

            io.to(airHockeyLobby[1].socketId).emit('gameStarting', {
                isPlayer2: true
            });

            // ריקון הלובי
            airHockeyLobby = [];
        }
    });

    // משחק הוקי אוויר
    socket.on('airHockeyMove', (data) => {
        socket.broadcast.emit('airHockeyMove', data);
    });

    socket.on('airHockeyPuck', (data) => {
        socket.broadcast.emit('airHockeyPuck', data);
    });

    socket.on('airHockeyScore', (score) => {
        socket.broadcast.emit('airHockeyScore', score);
    });

    socket.on('airHockeyClose', () => {
        socket.broadcast.emit('airHockeyClose');
    });

    // ========== מירוץ מכוניות ==========
    socket.on('joinRacingLobby', (data) => {
        console.log(`\x1b[33m🔍 joinRacingLobby - קיבלתי בקשה:`, data, '\x1b[0m');
        
        const playerData = {
            socketId: socket.id,
            username: data.username || users[socket.id]?.username || 'אורח',
            ping: users[socket.id]?.ping || 0
        };

        // הסרת שחקן קודם אם קיים
        racingLobby = racingLobby.filter(p => p.socketId !== socket.id);

        // הוספה ללובי
        racingLobby.push(playerData);
        
        console.log(`\x1b[36m🏎️  ${playerData.username} נכנס ללובי מירוץ (${racingLobby.length}/6)\x1b[0m`);
        console.log(`\x1b[35m📋 רשימת שחקנים בלובי מירוץ:`, racingLobby.map(p => p.username), '\x1b[0m');

        // שליחת עדכון לכל מי שבלובי (כולל השחקן שהרגע נכנס!)
        racingLobby.forEach(player => {
            console.log(`\x1b[32m📤 שולח עדכון מירוץ ל-${player.username} (${player.socketId})\x1b[0m`);
            io.to(player.socketId).emit('racingLobbyUpdate', racingLobby);
        });
    });

    socket.on('leaveRacingLobby', () => {
        const username = users[socket.id]?.username;
        racingLobby = racingLobby.filter(p => p.socketId !== socket.id);
        
        if (username) {
            console.log(`\x1b[33m👋 ${username} יצא מלובי המירוץ\x1b[0m`);
        }

        // עדכון שאר השחקנים
        racingLobby.forEach(player => {
            io.to(player.socketId).emit('racingLobbyUpdate', racingLobby);
        });
    });

    socket.on('startRacingGame', () => {
        if (racingLobby.length >= 2 && racingLobby.length <= 6) {
            console.log(`\x1b[32m✅ מירוץ מתחיל עם ${racingLobby.length} שחקנים!\x1b[0m`);

            // שליחת התחלת משחק לכל השחקנים
            racingLobby.forEach((player, index) => {
                io.to(player.socketId).emit('racingGameStarting', {
                    playerIndex: index,
                    players: racingLobby
                });
            });

            // ריקון הלובי
            racingLobby = [];
        }
    });

    socket.on('racingCarUpdate', (data) => {
        socket.broadcast.emit('racingCarUpdate', data);
    });

    socket.on('racingFinish', (data) => {
        console.log(`\x1b[35m🏁 ${data.username} סיים במקום ${data.position}!\x1b[0m`);
        
        // פרס כסף בהתאם למקום
        if (users[socket.id]) {
            let prize = 0;
            if (data.position === 1) prize = 100;
            else if (data.position === 2) prize = 50;
            else if (data.position === 3) prize = 25;
            
            if (prize > 0) {
                users[socket.id].money += prize;
                console.log(`\x1b[32m💰 ${data.username} זכה ב-₪${prize}!\x1b[0m`);
            }
        }
    });

    // התנתקות
    socket.on('disconnect', () => {
        if (users[socket.id]) {
            const user = users[socket.id];
            const sessionTime = Math.floor((Date.now() - user.joinTime) / 1000);
            
            console.log(`\x1b[31m❌ ${user.username} עזב את האולם (זמן במערכת: ${sessionTime}s)\x1b[0m`);
            
            // הסרה מרשימת ממתינים להוקי אוויר
            waitingPlayers = waitingPlayers.filter(p => p.socketId !== socket.id);
            
            // הסרה מלובי הוקי אוויר
            const wasInLobby = airHockeyLobby.some(p => p.socketId === socket.id);
            airHockeyLobby = airHockeyLobby.filter(p => p.socketId !== socket.id);
            
            // עדכון שאר השחקנים בלובי
            if (wasInLobby) {
                airHockeyLobby.forEach(player => {
                    io.to(player.socketId).emit('lobbyUpdate', airHockeyLobby);
                });
            }

            // הסרה מלובי מירוץ
            const wasInRacingLobby = racingLobby.some(p => p.socketId === socket.id);
            racingLobby = racingLobby.filter(p => p.socketId !== socket.id);
            
            // עדכון שאר השחקנים בלובי מירוץ
            if (wasInRacingLobby) {
                racingLobby.forEach(player => {
                    io.to(player.socketId).emit('racingLobbyUpdate', racingLobby);
                });
            }
            
            // הודעת עזיבה
            io.emit('chat', {
                username: 'מערכת',
                message: `${user.username} עזב את האולם 👋`
            });
            
            // מחיקת המשתמש
            delete users[socket.id];
            
            // עדכון מספר משתמשים
            io.emit('userCount', Object.keys(users).length);
            
            // עדכון רשימת משתמשים
            io.emit('users', users);
            
            // הודעה ל-peers לסגור חיבור
            io.emit('userLeft', socket.id);
        }
    });
});

// הפעלת השרת
const PORT = process.env.PORT || 3000;
http.listen(PORT, () => {
    console.log('\x1b[35m');
    console.log('═══════════════════════════════════════════════════════');
    console.log('');
    console.log('    🎬  אולם קולנוע אונליין 2.0  🎬');
    console.log('');
    console.log('═══════════════════════════════════════════════════════');
    console.log('\x1b[0m');
    console.log(`\x1b[32m🚀 השרת רץ על פורט ${PORT}\x1b[0m`);
    console.log(`\x1b[36m🌐 פתח דפדפן: http://localhost:${PORT}\x1b[0m`);
    console.log(`\x1b[33m💡 טיפ: פתח כמה טאבים לחוויית multiplayer!\x1b[0m`);
    console.log('\x1b[35m═══════════════════════════════════════════════════════\x1b[0m');
    console.log('');
    console.log('\x1b[90m📊 לוג פעילות:\x1b[0m');
    console.log('');
});