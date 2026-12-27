# Online e deya: Render (server) + Vercel (page)

Age **Render**, tarpor **Vercel**. Karon Vercel er lagbe Render er thikana.

## 0. Code GitHub e pathao

`render.yaml`, `vercel.json` ar notun code GitHub er `main` branch e thaka lagbe.

## 0.1 Google login (Firebase)

Player ra Google diye login kore, Firebase project `pstu-among-us-game` er maddhome. Project er tothyo `shared/firebase.ts` e ache; oigulo gopon na.

Je je thikana theke login hobe, ta Firebase ke janate hoy:

1. https://console.firebase.google.com/project/pstu-among-us-game/authentication/settings kholo.
2. **Authorized domains → Add domain**: `localhost` (nijer computer e test er jonno).
3. Dhap 2 er pore Vercel er thikana ta o jog koro, jemon `tomar-game.vercel.app` (`https://` chhara).

Bot diye test korte login bondho korte: `server/.env` e `LOGIN=off` ar `client/.env` e `VITE_LOGIN=off`. Online e eta kaj kore na.

## 1. Render: game server

1. https://render.com e GitHub account diye dhoko.
2. **New → Blueprint** chapo, `PSTU-AMONG-US-GAME` repo bacho.
3. Render nije `render.yaml` pore: Node, Singapore, Free. Shudhu ekta naam dao, tarpor deploy chapo.
4. Shesh hole service er page e upore thikana dekhbe, jemon `https://pstu-among-us-server.onrender.com`. Naam age keu niye thakle shathe onno okkhor thakbe. **Eta copy koro.**
5. Browser e thikana ta kholo. Error chhara page (khali holeo) khulle server chalu.

## 2. Vercel: game er page

1. https://vercel.com e GitHub account diye dhoko.
2. **Add New → Project** chapo, oi repo Import koro.
3. Root Directory, Build Command esob **bodlabe na**: `vercel.json` e lekha ache.
4. **Environment Variables** e eta dao:
   - Key: `VITE_SERVER_URL`
   - Value: Render er thikana (`https://...onrender.com`)
5. **Deploy** chapo. Shesh hole je link pabe, setai game er link. Oi thikana ta Firebase er **Authorized domains** e jog koro (dhap 0.1), na hole login hobe na.

`VITE_SERVER_URL` na dile build ichchha korei thame ar karon ta lekhe. Pore bodlale Vercel e **Redeploy** korte hobe, karon thikana ta build er shomoy boshe jay.

## 3. Test

- Duita alada phone e, mobile data diye, link ta kholo. Ekjon room khulbe, arekjon code diye dhukbe.
- Mic er button chepe Allow dao, kotha shona jay kina dekho.
- Khela shuru korte 8 jon lagbe.

## Jana dorkar

- **Free server ghumay:** 15 minute keu na thakle. Tokhon prothom jon "সার্ভার জাগছে" dekhbe, prai 1 minute. Khelar din age theke link ta ekbar khule rakho, ba paid plan nao (`render.yaml` e `plan` bodlao).
- **Server er code push korle server restart hoy** ar cholonto khela shesh hoye jay. Khelar shomoy push koro na. Shudhu page er code push korle server thame na.
- **Server ektai rakho.** Room gulo ek server er memory te thake, `numInstances` barale room code khuje pabe na.
- **Voice:** kichhu mobile network e awaj jukto hote TURN server lage. Kono TURN company theke thikana nile Render er **Environment** e `VOICE_TURN`, `VOICE_TURN_USER`, `VOICE_TURN_PASSWORD` dao. Egulo GitHub e likho na. Bistarito: [VOICE-CHAT.md](VOICE-CHAT.md)
- **Vercel er free plan** shudhu nijer, byabsha chhara kaj er jonno.

## Shomossha hole

| Ki dekhcho | Ki korbe |
|---|---|
| Vercel build e "Set VITE_SERVER_URL" | Dhap 2 er 4 number koro, tarpor Redeploy |
| "সার্ভারের সাথে যোগাযোগ করা যাচ্ছে না" | Render e service chalu kina ar `VITE_SERVER_URL` thik kina dekho |
| "এই ঠিকানা থেকে লগইন এখনো চালু হয়নি" | Page er thikana Firebase er Authorized domains e jog koro (dhap 0.1) |
| Messenger/Facebook er bhitor theke login hoy na | Google oikhane login atkay. Link ta Chrome ba Safari te kholo |
| Render build fail | Render er **Logs** er shesh koyek line amake pathao |
