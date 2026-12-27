# Voice chat

## Kivabe kaj kore

- Awaj **shorashori browser theke browser e** jay (WebRTC, P2P). Beshi hole 15 jon, tai alada voice server (SFU) lage na.
- Browser gulor porichoy koray game er nijer server, ager WebSocket diyei. Notun kono package nei.
- **Ke kar kotha shunbe ta server thik kore**, nijer hishab er position, morar khobor ar game er obostha dekhe. Je shunte parbe na, tar kache awaj pathanoi hoy na.
- Room er baire kono signal jay na. Server prottek signal er room, prapok, akar ar porimaan dekhe.

| Shomoy | Ke kake shone |
|---|---|
| Lobby, countdown, game shesh | Shobai shobaike |
| Khela, jibito | 3 m porjonto puro awaj, tarpor kome, 22 m e chup. Deyal er pichone chapa |
| Khela, mrito | Mritora nijeder shobaike shone, ar kacher jibito der. Jibitora mrito der shone na |
| Meeting | Jibitora shobai shobaike puro awaj e. Mritora shudhu shone ar nijeder moddhe bole |

Niyom bodlate: `shared/voice.ts` er `VOICE` (duratto, bitrate) ar `VOICE_RULES` (kon shomoy ke kake shone).

## Nijer computer e chalano

Node 24 ba notun lagbe. Duita alada terminal e:

```powershell
cd "E:\Among Us PSTU\server"; npm install; npm run dev
```
```powershell
cd "E:\Among Us PSTU\client"; npm install; npm run dev
```

Tarpor browser e `http://localhost:5173`. Duita window khule ek room e dhukle voice jukto hobe. Echo erate headphone byabohar koro.

**Mic shudhu `https` ba `localhost` e chole.** Eta browser er niyom. Tai ghorer wifi te phone e `http://192.168...` khulle khela ar shona jabe, kintu mic cholbe na.

## Test

```powershell
cd "E:\Among Us PSTU\server"; npm run test:voice
```
```powershell
cd "E:\Among Us PSTU\server"; npm run test:voice:browser
```

Prothom ta server er niyom dekhe. Ditiyo ta 4 ta ashol (adrisho) Chrome khule nokol mic er awaj pathay, pray 1 minute lage.

## Online e deya

Lagbe: ekta Linux server (VPS), ekta domain. Nicher `game.example.com`, `ws.example.com`, `turn.example.com` er jaygay nijer naam boshao.

1. Domain er 3 ta naam VPS er IP te dekhao.
2. Puro project folder ta VPS e nao (`server` er `../shared` lage), tarpor `cd server && npm ci`.
3. Client build koro. `VITE_SERVER_URL` build er shomoy boshe jay, tai ager thekei dite hobe:
   ```powershell
   cd "E:\Among Us PSTU\client"; $env:VITE_SERVER_URL = "wss://ws.example.com"; npm run build
   ```
   `client/dist` er bhitorer file gulo VPS er `/srv/pstu` te rakho.
4. Caddy install koro, https nijei kore ney. `/etc/caddy/Caddyfile`:
   ```
   game.example.com {
     root * /srv/pstu
     encode gzip zstd
     file_server
   }
   ws.example.com {
     reverse_proxy 127.0.0.1:2567
   }
   ```
5. TURN server (coturn) install koro. Kichu mobile network shorashori jukto hote dey na, tader jonno eta lage. `/etc/turnserver.conf`:
   ```
   listening-port=3478
   use-auth-secret
   static-auth-secret=EKTA_LOMBA_GOPON_LEKHA
   realm=turn.example.com
   external-ip=VPS_ER_PUBLIC_IP
   min-port=49160
   max-port=49999
   no-multicast-peers
   denied-peer-ip=10.0.0.0-10.255.255.255
   denied-peer-ip=127.0.0.0-127.255.255.255
   denied-peer-ip=172.16.0.0-172.31.255.255
   denied-peer-ip=192.168.0.0-192.168.255.255
   ```
   Gopon lekha banate: `openssl rand -hex 32`
6. Firewall e kholo: TCP 80, 443; TCP ar UDP 3478; UDP 49160-49999. **2567 baire kholo na.**
7. Game server chalao. `/etc/systemd/system/pstu.service`:
   ```
   [Service]
   WorkingDirectory=/opt/pstu/server
   EnvironmentFile=/etc/pstu.env
   ExecStart=/usr/bin/npm start
   Restart=always
   User=www-data
   [Install]
   WantedBy=multi-user.target
   ```
   `/etc/pstu.env`:
   ```
   PORT=2567
   VOICE_TURN=turn:turn.example.com:3478?transport=udp,turn:turn.example.com:3478?transport=tcp
   VOICE_TURN_SECRET=coturn_er_oi_eki_gopon_lekha
   ```
   Tarpor `sudo chmod 600 /etc/pstu.env` ar `sudo systemctl enable --now pstu coturn caddy`.

Ekta-i server process chalao: room gulo tar memory te thake. Restart dile cholonto khela shesh hoye jay.

## Environment variable

| Naam | Kothay | Ki |
|---|---|---|
| `VITE_SERVER_URL` | client build | Game server er thikana, `wss://…`. Na dile page er host, port 2567 |
| `PORT` | server | Na dile 2567 |
| `VOICE_STUN` | server | Na dile Google er free STUN. Comma diye onekgulo, khali dile bondho |
| `VOICE_TURN` | server | TURN er thikana, comma diye onekgulo |
| `VOICE_TURN_SECRET` | server | coturn er `static-auth-secret`. Browser e jay na; browser shudhu 24 ghontar login pay |
| `VOICE_TURN_USER`, `VOICE_TURN_PASSWORD` | server | Secret er bodole sthayi login, jodi TURN company ta-i dey. **Eta player er browser e jay** |
| `VOICE_RELAY=1` | server | Shob awaj TURN diye. `VOICE_TURN` lagbe |

## Goponiyota

P2P te ek room er player ra technically eke onner **IP address** dekhte pare. Ochena lok er sathe khelle `VOICE_RELAY=1` dao; tokhon TURN server er data beshi khoroch hobe. Awaj kothao record hoy na ar pothe encrypted thake.
