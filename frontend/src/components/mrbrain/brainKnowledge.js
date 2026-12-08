// ==========================================================
// ASK MR.BRAIN - KNOWLEDGE LIST (English + Tamil)
// ==========================================================
//
// Mr.Brain has no AI service behind him: every answer lives here.
// Each topic has
//   keys     words / phrases that point to it (English, Tamil
//            script and Tanglish). A longer phrase counts more.
//   en / ta  the answer - a string, or a function of ctx
//            ({ event, singer }) for live details like the venue.
//   shots    optional step-by-step screenshots (public/mr-brain/shots/...)
//   go       optional "take me there" buttons
//   next     follow-up suggestions (topic ids)
//
// To teach Mr.Brain something new, add a topic below - no other
// file needs to change. Questions he can't match are sent to
// the Admin portal's "Ask Mr.Brain" inbox.
// ==========================================================

export const CONTACT = {
    whatsapp: "+91 88078 07498",
    whatsappLink: "https://wa.me/918807807498",
    phone: "+91 98417 96046",
    instagram: "@officialbeatsinfinity",
    email: "beatsinfinity23@gmail.com"
};

export const FEE = 700;

// ---------- live event helpers ----------

const MONTHS_TA = ["ஜனவரி", "பிப்ரவரி", "மார்ச்", "ஏப்ரல்", "மே", "ஜூன்", "ஜூலை", "ஆகஸ்ட்", "செப்டம்பர்", "அக்டோபர்", "நவம்பர்", "டிசம்பர்"];

const parseDate = value => {
    if (!value) return null;
    const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
    return Number.isNaN(date.getTime()) ? null : date;
};

export const formatEventDate = (value, lang) => {
    const date = parseDate(value);
    if (!date) return "";
    if (lang === "ta") return `${date.getDate()} ${MONTHS_TA[date.getMonth()]} ${date.getFullYear()}`;
    return date.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
};

export const formatEventTime = (value, lang) => {
    if (!value) return "";
    const [h, m] = String(value).split(":").map(Number);
    if (Number.isNaN(h)) return "";
    const hour12 = ((h + 11) % 12) + 1;
    const mins = String(m || 0).padStart(2, "0");
    if (lang === "ta") {
        const part = h < 12 ? "காலை" : h < 16 ? "மதியம்" : h < 19 ? "மாலை" : "இரவு";
        return `${part} ${hour12}:${mins}`;
    }
    return `${hour12}:${mins} ${h < 12 ? "AM" : "PM"}`;
};

const eventLine = (event, lang) => {
    if (!event?.name) {
        return lang === "ta"
            ? "அடுத்த நிகழ்ச்சியின் விவரங்கள் இன்னும் அறிவிக்கப்படவில்லை - விரைவில் Events பக்கத்தில் வரும்! 🎶"
            : "The next event hasn't been announced yet - keep an eye on the Events page, it'll be up soon! 🎶";
    }
    const date = formatEventDate(event.event_date, lang);
    const time = formatEventTime(event.event_time, lang);
    if (lang === "ta") {
        return [
            `நம்ம அடுத்த நிகழ்ச்சி **${event.name}** 🎤`,
            date && `📅 தேதி: ${date}`,
            time && `⏰ நேரம்: ${time}`,
            `📍 இடம்: ${event.venue || "விரைவில் அறிவிக்கப்படும்"}`
        ].filter(Boolean).join("\n");
    }
    return [
        `Our next event is **${event.name}** 🎤`,
        date && `📅 Date: ${date}`,
        time && `⏰ Time: ${time}`,
        `📍 Venue: ${event.venue || "to be announced soon"}`
    ].filter(Boolean).join("\n");
};

// ---------- friendly openers so Mr.Brain doesn't sound canned ----------

export const OPENERS = {
    en: ["Sure! ", "Happy to help 😊 ", "Good question! ", "Of course! ", "Here you go! "],
    ta: ["கண்டிப்பாக! ", "சொல்றேன் 😊 ", "நல்ல கேள்வி! ", "சரி! ", "இதோ! "]
};

// ---------- topics ----------

export const TOPICS = [

    {
        id: "greeting",
        noOpener: true,
        keys: ["hi", "hello", "hey", "hai", "hii", "good morning", "good evening", "vanakkam", "வணக்கம்", "ஹாய்", "ஹலோ"],
        en: ctx => `Hi${ctx.singer?.firstName ? ` ${ctx.singer.firstName}` : ""}! 👋 I'm Mr.Brain, your Beats Infinity buddy. Ask me anything - joining, adding your songs, payment, or event details. You can type or tap the 🎤 and just talk to me!`,
        ta: ctx => `வணக்கம்${ctx.singer?.firstName ? ` ${ctx.singer.firstName}` : ""}! 👋 நான் மிஸ்டர் பிரெயின், உங்க Beats Infinity நண்பன். சேர்வது, பாடல் சேர்ப்பது, பணம் செலுத்துவது, நிகழ்ச்சி விவரம் - எதுவானாலும் கேளுங்க. டைப் பண்ணலாம், இல்ல 🎤 அழுத்தி பேசலாம்!`,
        next: ["join", "add_songs", "event"]
    },

    {
        id: "thanks",
        noOpener: true,
        keys: ["thanks", "thank you", "thank u", "thx", "tq", "super", "great", "awesome", "nandri", "நன்றி", "சூப்பர்"],
        en: ["You're welcome! 🎶 Anything else I can help with?", "Anytime! 😊 Happy singing!", "Glad I could help! Shout if you need anything else 🎤"],
        ta: ["மகிழ்ச்சி! 🎶 வேற ஏதாவது உதவி வேணுமா?", "எப்போ வேணும்னாலும் கேளுங்க! 😊", "உதவ முடிஞ்சதுல சந்தோஷம்! 🎤"]
    },

    {
        id: "whoami",
        noOpener: true,
        keys: ["who are you", "your name", "are you a bot", "are you human", "robot", "mr brain", "mrbrain", "brain", "நீ யார்", "நீங்க யார்", "பிரெயின்"],
        en: "I'm Mr.Brain 🧠 - Beats Infinity's helper. I know my way around this website and our events. If I ever don't know something, I'll pass your question to the team and they'll WhatsApp you.",
        ta: "நான் மிஸ்டர் பிரெயின் 🧠 - Beats Infinity-யின் உதவியாளர். இந்த வெப்சைட்டும் நம்ம நிகழ்ச்சிகளும் எனக்கு நல்லா தெரியும். எனக்குத் தெரியாத கேள்வினா, டீமுக்கு அனுப்பிடுவேன் - அவங்க WhatsApp-ல பதில் சொல்வாங்க."
    },

    {
        id: "about",
        keys: ["what is beats infinity", "about beats infinity", "beats infinity", "karaoke", "what do you do", "who are beats infinity", "community", "பீட்ஸ் இன்பினிட்டி", "என்ன இது"],
        en: "Beats Infinity is a singing community 🎤 - we host live karaoke events where singers perform duets and solos together. You join once on this website, pick your songs, pay the registration fee, and our team pairs you with duet partners for the event.",
        ta: "Beats Infinity ஒரு பாடகர்கள் சமூகம் 🎤 - லைவ் கரோக்கி நிகழ்ச்சிகள் நடத்துறோம், அதுல பாடகர்கள் டூயட், சோலோ பாடுவாங்க. இந்த வெப்சைட்ல ஒருமுறை சேர்ந்து, உங்க பாடல்களைத் தேர்ந்தெடுத்து, கட்டணம் செலுத்தினா, எங்க டீம் உங்களுக்கு டூயட் ஜோடியை அமைக்கும்.",
        next: ["join", "event"]
    },

    {
        id: "join",
        keys: [
            "register", "registration", "join", "sign up", "signup", "new account", "create account", "how to join", "how do i register",
            "become a singer", "enroll", "register panna", "register pannradhu", "join panna", "eppadi join", "eppadi register",
            "பதிவு", "சேர", "சேருவது", "பதிவு செய்வது", "கணக்கு"
        ],
        en: "Joining takes about 2 minutes:\n1️⃣ Tap **Join Beats ∞ Infinity** at the top of the website\n2️⃣ Enter your 10-digit mobile number\n3️⃣ Enter the 6-digit OTP shown to you\n4️⃣ Create a 4-digit PIN (you'll log in with it)\n5️⃣ Fill in your name, date of birth and gender - done! 🎉\n\nAfter that you'll land on your dashboard to add your songs.",
        ta: "சேர 2 நிமிஷம் தான் ஆகும்:\n1️⃣ வெப்சைட் மேல இருக்கற **Join Beats ∞ Infinity** அழுத்துங்க\n2️⃣ உங்க 10 இலக்க மொபைல் நம்பர் கொடுங்க\n3️⃣ காட்டப்படும் 6 இலக்க OTP-யை டைப் பண்ணுங்க\n4️⃣ 4 இலக்க PIN உருவாக்குங்க (அதை வச்சு தான் login பண்ணுவீங்க)\n5️⃣ பெயர், பிறந்த தேதி, பாலினம் கொடுங்க - முடிஞ்சது! 🎉\n\nஅப்புறம் உங்க dashboard-ல பாடல்கள் சேர்க்கலாம்.",
        shots: [
            { src: "/mr-brain/shots/join-1-mobile.jpg", en: "Step 1-2: enter your mobile number", ta: "படி 1-2: மொபைல் நம்பர்" },
            { src: "/mr-brain/shots/join-2-otp.jpg", en: "Step 3: type the OTP", ta: "படி 3: OTP டைப் பண்ணுங்க" },
            { src: "/mr-brain/shots/join-3-pin.jpg", en: "Step 4: create your 4-digit PIN", ta: "படி 4: 4 இலக்க PIN" },
            { src: "/mr-brain/shots/join-4-details.jpg", en: "Step 5: your name, date of birth, gender", ta: "படி 5: பெயர், பிறந்த தேதி, பாலினம்" }
        ],
        go: [{ to: "/singer-registration", en: "Join now", ta: "இப்போ சேருங்க" }],
        next: ["add_songs", "login", "fee"]
    },

    {
        id: "login",
        keys: ["login", "log in", "sign in", "signin", "how to login", "cant login", "can't login", "unable to login", "login panna", "login aagala", "உள்நுழை", "லாகின்"],
        en: "To log in, tap **Login**, enter your registered mobile number and your 4-digit PIN, then tap **LOGIN**. 🔐\n\nTip: on your own phone you can turn on **Quick Login** to use your fingerprint or face next time.",
        ta: "Login பண்ண, **Login** அழுத்தி, உங்க பதிவு செய்த மொபைல் நம்பரும் 4 இலக்க PIN-உம் கொடுத்து **LOGIN** அழுத்துங்க. 🔐\n\nடிப்: உங்க சொந்த போன்ல **Quick Login** ஆன் பண்ணா, அடுத்த முறை கைரேகை அல்லது முகம் வச்சே login பண்ணலாம்.",
        shots: [{ src: "/mr-brain/shots/login.jpg", en: "Mobile number + 4-digit PIN, then LOGIN", ta: "மொபைல் நம்பர் + 4 இலக்க PIN, அப்புறம் LOGIN" }],
        go: [{ to: "/login", en: "Open Login", ta: "Login திற" }],
        next: ["forgot_pin", "quick_login"]
    },

    {
        id: "forgot_pin",
        keys: ["forgot", "forget", "forgot pin", "forget pin", "forgot password", "reset pin", "change pin", "new pin", "lost pin", "pin marandhuten", "pin maranthuten", "pin marandhu", "pin மறந்து", "பின் மறந்து", "மறந்துவிட்டேன்", "மறந்துட்டேன்"],
        en: "No worries, happens to everyone! 😅\n1️⃣ On the Login page tap **🔑 Forgot PIN?**\n2️⃣ Enter your registered mobile number and your date of birth\n3️⃣ Type the OTP that's shown\n4️⃣ Set a new 4-digit PIN and confirm it\n\nIf your date of birth doesn't match, message the team and they'll sort it out.",
        ta: "கவலை வேண்டாம், எல்லாருக்கும் நடக்கும்! 😅\n1️⃣ Login பக்கத்துல **🔑 Forgot PIN?** அழுத்துங்க\n2️⃣ பதிவு செய்த மொபைல் நம்பரும் பிறந்த தேதியும் கொடுங்க\n3️⃣ காட்டப்படும் OTP-யை டைப் பண்ணுங்க\n4️⃣ புது 4 இலக்க PIN வச்சு, மறுபடி உறுதி பண்ணுங்க\n\nபிறந்த தேதி பொருந்தலைனா, டீமுக்கு மெசேஜ் பண்ணுங்க - சரி பண்ணிடுவாங்க.",
        shots: [{ src: "/mr-brain/shots/forgot-pin.jpg", en: "Mobile number + date of birth to get an OTP", ta: "OTP பெற மொபைல் நம்பர் + பிறந்த தேதி" }],
        go: [{ to: "/login", en: "Open Login", ta: "Login திற" }],
        next: ["login", "contact"]
    },

    {
        id: "quick_login",
        keys: ["quick login", "fingerprint", "face id", "face unlock", "passkey", "biometric", "without pin", "கைரேகை"],
        en: "**Quick Login** lets you log in with your fingerprint, face or screen lock instead of typing your PIN 👆\nTo set it up: on the Login page enter your mobile number and PIN, then tap **Quick Login** and follow your phone's prompt. Next time, just tap **Quick Login as <your name>**.",
        ta: "**Quick Login** மூலம் PIN டைப் பண்ணாம கைரேகை, முகம் அல்லது ஸ்கிரீன் லாக் வச்சு login பண்ணலாம் 👆\nஅமைக்க: Login பக்கத்துல மொபைல் நம்பரும் PIN-உம் கொடுத்து, **Quick Login** அழுத்தி, போன் சொல்றபடி பண்ணுங்க. அடுத்த முறை **Quick Login as <உங்க பெயர்>** அழுத்தினா போதும்.",
        next: ["login"]
    },

    {
        id: "add_songs",
        keys: [
            "add song", "add songs", "register songs", "register song", "song register", "select songs", "choose songs", "pick songs",
            "how many songs", "my songs", "song list", "submit songs", "song selection", "duet", "duets", "6 songs", "six songs",
            "paatu", "pattu", "paattu", "song eppadi", "songs add", "பாடல்", "பாட்டு", "பாடல்கள்", "சேர்ப்பது"
        ],
        en: ctx => `Here's how to add your songs 🎵\n1️⃣ Log in and open **My Songs** on your dashboard\n2️⃣ Add **6 duet songs** - type the song name and movie under **Add a Song**, then tap **Add to my duet songs**\n3️⃣ You can also pick up to **3** of them from **Available Songs for Pairing** (songs other singers chose)\n${ctx.singer?.gender === "female" ? "" : "4️⃣ Male singers can add **1 solo** too (optional)\n"}⭐ Star up to 2 songs you'd love most\n✅ When all 6 are in, tap **Proceed to Payment**\n\nMore choices help us find you the best duet partners!`,
        ta: ctx => `பாடல்கள் சேர்ப்பது இப்படி 🎵\n1️⃣ Login பண்ணி dashboard-ல **My Songs** திறங்க\n2️⃣ **6 டூயட் பாடல்கள்** சேர்க்கணும் - **Add a Song**-ல பாடல் பெயரும் படப் பெயரும் டைப் பண்ணி **Add to my duet songs** அழுத்துங்க\n3️⃣ அதுல **3** வரை **Available Songs for Pairing**-லிருந்து (மற்ற பாடகர்கள் தேர்ந்த பாடல்கள்) எடுக்கலாம்\n${ctx.singer?.gender === "female" ? "" : "4️⃣ ஆண் பாடகர்கள் **1 சோலோ** பாடலும் சேர்க்கலாம் (விருப்பம்)\n"}⭐ ரொம்ப பிடிச்ச 2 பாடல்களுக்கு ஸ்டார் போடலாம்\n✅ 6-ம் சேர்ந்ததும் **Proceed to Payment** அழுத்துங்க\n\nநிறைய தேர்வு இருந்தா நல்ல டூயட் ஜோடி கிடைக்கும்!`,
        shots: [
            { src: "/mr-brain/shots/songs-add.jpg", en: "Type the song and movie under Add a Song", ta: "Add a Song-ல பாடல், படம் டைப் பண்ணுங்க" },
            { src: "/mr-brain/shots/songs-list.jpg", en: "Your songs, the ⭐ star and Proceed to Payment", ta: "உங்க பாடல்கள், ⭐ ஸ்டார், Proceed to Payment" }
        ],
        go: [{ to: "/singer-dashboard", en: "Go to My Songs", ta: "My Songs போ" }],
        next: ["available_songs", "solo", "payment"]
    },

    {
        id: "available_songs",
        keys: ["available songs", "available songs for pairing", "song pool", "pool", "other singers songs", "already selected", "already selected by different singer", "select from available", "approval", "awaiting approval", "awaiting team approval"],
        en: "**Available Songs for Pairing** shows songs other singers have chosen (without their names) 🎶 Tap **Select This Song** on one and it joins your 6 duets - you can pick up to **3** this way.\n• Picks show *awaiting team approval* until the team confirms\n• **Already Selected by Different Singer** means someone else took it\n• Other singers' songs appear only after they tap Proceed to Payment, so check back later if the list is short.",
        ta: "**Available Songs for Pairing**-ல மற்ற பாடகர்கள் தேர்ந்த பாடல்கள் (பெயர் இல்லாம) தெரியும் 🎶 ஒண்ணுல **Select This Song** அழுத்தினா அது உங்க 6 டூயட்ல சேரும் - இப்படி **3** வரை எடுக்கலாம்.\n• டீம் உறுதி செய்யும் வரை *awaiting team approval*-னு காட்டும்\n• **Already Selected by Different Singer**-னா வேற ஒருத்தர் எடுத்துட்டாங்க\n• மற்றவங்க Proceed to Payment அழுத்தின பிறகு தான் அவங்க பாடல்கள் வரும் - லிஸ்ட் சின்னதா இருந்தா அப்புறம் பாருங்க.",
        shots: [{ src: "/mr-brain/shots/songs-available.jpg", en: "Tap Select This Song on one you like", ta: "பிடிச்ச பாடல்ல Select This Song அழுத்துங்க" }],
        go: [{ to: "/singer-dashboard", en: "Go to My Songs", ta: "My Songs போ" }],
        next: ["add_songs", "pairing"]
    },

    {
        id: "solo",
        keys: ["solo", "solo song", "sing alone", "single song", "சோலோ", "தனியா"],
        en: "Male singers can add **1 solo song** - it's optional 🎤 Under **Add a Song**, switch to **Solo (optional)**, type the song and tap **Add as my solo**. Solos aren't paired with anyone. (Female singers sing duets only at the moment.)",
        ta: "ஆண் பாடகர்கள் **1 சோலோ பாடல்** சேர்க்கலாம் - விருப்பம் தான் 🎤 **Add a Song**-ல **Solo (optional)** தேர்ந்து, பாடல் டைப் பண்ணி **Add as my solo** அழுத்துங்க. சோலோ யாருடனும் ஜோடி சேர்க்கப்படாது. (இப்போதைக்கு பெண் பாடகர்கள் டூயட் மட்டும்.)",
        next: ["add_songs"]
    },

    {
        id: "star",
        keys: ["star", "preferred", "favourite", "favorite", "priority", "top priority", "ஸ்டார்", "பிடித்த"],
        en: "Tap the ☆ next to a duet to make it ⭐ **preferred** - you can star up to **2**. It tells the team which songs you'd love most when pairing. Tap again to remove it.",
        ta: "டூயட் பக்கத்துல இருக்கற ☆ அழுத்தினா அது ⭐ **preferred** ஆகும் - **2** வரை ஸ்டார் போடலாம். ஜோடி அமைக்கும்போது உங்களுக்கு ரொம்ப பிடிச்ச பாடல் எதுன்னு டீமுக்கு தெரியும். மறுபடி அழுத்தினா நீக்கிடலாம்.",
        next: ["add_songs"]
    },

    {
        id: "change_songs",
        keys: ["change song", "change my song", "remove song", "delete song", "edit song", "replace song", "wrong song", "modify", "song maathanum", "song mathanum", "மாற்ற", "நீக்க"],
        en: "Before you tap **Proceed to Payment**, you can remove a song (✕ next to it) and add another. Once you've proceeded, your selection is locked 🔒 - if you really need a change after that, ask the team and they'll help.",
        ta: "**Proceed to Payment** அழுத்துறதுக்கு முன்னாடி, பாடல் பக்கத்துல ✕ அழுத்தி நீக்கிட்டு வேற சேர்க்கலாம். Proceed பண்ணிட்டா தேர்வு லாக் ஆகிடும் 🔒 - அதுக்கப்புறம் கண்டிப்பா மாற்றணும்னா டீமிடம் கேளுங்க.",
        next: ["contact", "add_songs"]
    },

    {
        id: "duplicate",
        keys: ["similar song", "already exists", "song exists", "different song", "duplicate", "same song", "catalogue"],
        en: "If you see *\"A similar song already exists\"*, the site is just checking you don't add the same song twice with a different spelling. If it really is a different song (say, same name from another movie), confirm it and it'll be added.",
        ta: "*\"A similar song already exists\"*-னு வந்தா, ஒரே பாடலை வேற எழுத்துக்கூட்டல்ல இரண்டு முறை சேர்க்காம இருக்க சைட் சரிபார்க்குது. உண்மையிலேயே வேற பாடல்னா (உதா: வேற படத்துல அதே பெயர்), உறுதி பண்ணினா சேர்ந்திடும்.",
        next: ["add_songs"]
    },

    {
        id: "fee",
        keys: ["fee", "fees", "cost", "price", "how much", "charges", "amount", "registration fee", "evlo", "evvalavu", "panam evlo", "கட்டணம்", "எவ்வளவு", "விலை"],
        en: ctx => `The registration fee is **₹${FEE}** per event 💳 - a one-time fee that covers all your songs for that event, plus food and tea at the venue 🍽️☕${ctx.walletNote ? `\n${ctx.walletNote.en}` : ""}`,
        ta: ctx => `பதிவுக் கட்டணம் ஒரு நிகழ்ச்சிக்கு **₹${FEE}** 💳 - அந்த நிகழ்ச்சிக்கான உங்க எல்லா பாடல்களுக்கும், அங்கே தரப்படும் சாப்பாடு, டீக்கும் சேர்த்து ஒரே முறை கட்டணம் 🍽️☕${ctx.walletNote ? `\n${ctx.walletNote.ta}` : ""}`,
        next: ["payment", "wallet"]
    },

    {
        id: "payment",
        keys: ["payment", "pay", "how to pay", "upi", "gpay", "google pay", "phonepe", "paytm", "qr", "qr code", "scan", "proceed to payment", "i have made the payment", "pay panna", "eppadi pay", "panam kattanum", "பணம்", "செலுத்த", "கட்ட"],
        en: `Paying is easy 💳\n1️⃣ After adding your songs, tap **Proceed to Payment** and confirm\n2️⃣ Scan the QR code with any UPI app (GPay, PhonePe, Paytm…) and pay **₹${FEE}**\n3️⃣ Come back and tap **I HAVE MADE THE PAYMENT**\n\nIt shows **Pending** until our admin checks it, then turns **Paid** ✅ Please don't pay twice!`,
        ta: `பணம் செலுத்துவது சுலபம் 💳\n1️⃣ பாடல்கள் சேர்த்ததும் **Proceed to Payment** அழுத்தி உறுதி பண்ணுங்க\n2️⃣ எந்த UPI ஆப்-லயும் (GPay, PhonePe, Paytm…) QR கோடை ஸ்கேன் பண்ணி **₹${FEE}** செலுத்துங்க\n3️⃣ திரும்ப வந்து **I HAVE MADE THE PAYMENT** அழுத்துங்க\n\nஅட்மின் சரிபார்க்கும் வரை **Pending**-னு காட்டும், அப்புறம் **Paid** ✅ ஆகும். தயவுசெய்து இரண்டு முறை கட்டாதீங்க!`,
        shots: [
            { src: "/mr-brain/shots/payment-qr.jpg", en: "Scan the QR with any UPI app", ta: "எந்த UPI ஆப்-லயும் QR ஸ்கேன் பண்ணுங்க" },
            { src: "/mr-brain/shots/payment-done.jpg", en: "Then tap I HAVE MADE THE PAYMENT", ta: "அப்புறம் I HAVE MADE THE PAYMENT அழுத்துங்க" }
        ],
        go: [{ to: "/singer-dashboard", en: "Go to my dashboard", ta: "Dashboard போ" }],
        next: ["payment_pending", "wallet"]
    },

    {
        id: "payment_pending",
        keys: ["pending", "payment", "payment pending", "not confirmed", "verify payment", "payment status", "still pending", "when confirmed", "confirmed", "not verified", "paid but", "payment not updated", "pending la iruku", "இன்னும் பெண்டிங்"],
        en: "**Pending** just means our admin hasn't matched your payment yet - they check every payment by hand 🧾 It turns **Paid** as soon as they've checked it. Please don't pay again. If it's taking long, tell the team and share your UPI transaction ID.",
        ta: "**Pending**-னா அட்மின் இன்னும் உங்க பணத்தை சரிபார்க்கலை - ஒவ்வொரு பணத்தையும் கைமுறையா பார்க்கறாங்க 🧾 அவங்க சரிபார்த்ததும் **Paid** ஆகிடும். மறுபடி கட்டாதீங்க. ரொம்ப நேரம் ஆனா, உங்க UPI transaction ID-யோட டீமுக்கு சொல்லுங்க.",
        next: ["contact"]
    },

    {
        id: "wallet",
        keys: ["wallet", "refund", "money back", "balance", "credit", "cancel", "can't attend", "cannot attend", "not coming", "absent", "வாலட்", "திருப்பி", "வர முடியாது"],
        en: "If the team gives you a refund (for example when you couldn't attend), it goes into your **wallet** 👛 on your dashboard. Your wallet pays towards your next event automatically - if it covers the whole fee you won't need to pay at all. Wallet money doesn't expire, but it can't be withdrawn as cash. Refund decisions are made by the team.",
        ta: "டீம் உங்களுக்கு பணம் திருப்பித் தந்தா (உதா: வர முடியாத போது), அது உங்க dashboard-ல **wallet**-க்கு 👛 போகும். அடுத்த நிகழ்ச்சிக்கு wallet தானாகவே கட்டணத்துல கழியும் - முழுக் கட்டணமும் இருந்தா எதுவும் கட்ட வேண்டாம். Wallet பணம் காலாவதியாகாது, ஆனா கையில பணமா எடுக்க முடியாது. திருப்பித் தருவதை டீம் தான் முடிவு செய்யும்.",
        next: ["fee", "contact"]
    },

    {
        id: "pairing",
        keys: ["pairing", "partner", "duet partner", "who will i sing with", "pair", "paired", "jodi", "partner yaar", "pairing status", "final list", "ஜோடி", "யாருடன்"],
        en: "Once your songs are in and payment is confirmed, our team pairs you with duet partners who chose the same songs 💑🎶 You'll see who you're singing with under **Pairing Status** on your dashboard once it's ready. Your ⭐ starred songs get extra attention!",
        ta: "உங்க பாடல்கள் சேர்ந்து, பணம் உறுதியானதும், அதே பாடல்களைத் தேர்ந்தவங்களோட எங்க டீம் டூயட் ஜோடி அமைக்கும் 💑🎶 தயாரானதும் dashboard-ல **Pairing Status**-ல யாருடன் பாடுறீங்கன்னு தெரியும். ⭐ ஸ்டார் போட்ட பாடல்களுக்கு முன்னுரிமை!",
        go: [{ to: "/singer-dashboard", en: "Open my dashboard", ta: "Dashboard திற" }],
        next: ["event", "add_songs"]
    },

    {
        id: "event",
        keys: [
            "event", "next event", "upcoming event", "venue", "where", "location", "address", "place", "date", "when", "time", "timing",
            "schedule", "what time", "which day", "show", "programme", "program", "enga", "eppo", "endha idam", "nigazhchi",
            "நிகழ்ச்சி", "இடம்", "எங்கே", "எப்போது", "தேதி", "நேரம்"
        ],
        en: ctx => `${eventLine(ctx.event, "en")}\n\nFull details are on the Events page.`,
        ta: ctx => `${eventLine(ctx.event, "ta")}\n\nமுழு விவரம் Events பக்கத்துல இருக்கு.`,
        go: [{ to: "/events", en: "Open Events", ta: "Events திற" }],
        next: ["parking", "food", "dress_code"]
    },

    {
        id: "seats",
        keys: ["seats", "seat", "slots", "spots", "full", "housefull", "available seats", "how many singers", "seats left", "இருக்கை", "இடம் இருக்கா"],
        en: ctx => ctx.event?.max_seats
            ? `${ctx.event.filled_seats || 0} of ${ctx.event.max_seats} seats are filled for **${ctx.event.name}** 🎟️ ${Number(ctx.event.filled_seats || 0) >= Number(ctx.event.max_seats) ? "It's full right now - message the team and they'll guide you." : "Join soon to grab yours!"}`
            : "Seat numbers for the next event haven't been posted yet - check the Events page soon 🎟️",
        ta: ctx => ctx.event?.max_seats
            ? `**${ctx.event.name}**-க்கு ${ctx.event.max_seats}-ல ${ctx.event.filled_seats || 0} இடங்கள் நிரம்பிடுச்சு 🎟️ ${Number(ctx.event.filled_seats || 0) >= Number(ctx.event.max_seats) ? "இப்போ நிரம்பிடுச்சு - டீமுக்கு மெசேஜ் பண்ணுங்க, வழிகாட்டுவாங்க." : "சீக்கிரம் சேருங்க!"}`
            : "அடுத்த நிகழ்ச்சிக்கான இருக்கை விவரம் இன்னும் வரலை - Events பக்கத்தைப் பாருங்க 🎟️",
        go: [{ to: "/events", en: "Open Events", ta: "Events திற" }],
        next: ["join", "event"]
    },

    {
        id: "parking",
        boost: 2,
        keys: ["parking", "park", "parked", "park my", "bike", "bikes", "two wheeler", "scooter", "car", "cars", "vehicle", "பார்க்கிங்", "வண்டி", "பைக்", "கார்"],
        en: "Parking is easy 🏍️🚗\n• **Bikes** can be parked in front of the premises\n• **Cars** can be parked on the road",
        ta: "பார்க்கிங் சுலபம் 🏍️🚗\n• **பைக்குகளை** இடத்தின் முன்னாடியே நிறுத்தலாம்\n• **கார்களை** ரோட்டில் நிறுத்தலாம்",
        next: ["event", "dress_code"]
    },

    {
        id: "food",
        boost: 2,
        keys: ["food", "foods", "snacks", "snack", "dinner", "lunch", "meal", "meals", "eat", "tea", "refreshments", "food provided", "is food included", "sapadu", "saapadu", "tiffin", "சாப்பாடு", "உணவு", "டீ", "சிற்றுண்டி"],
        en: `Yes! 🍽️☕ **Food and tea are provided at the venue** - it's all included in your ₹${FEE} registration fee, so you don't need to pay anything extra. Just come hungry and ready to sing! 🎤`,
        ta: `ஆமாம்! 🍽️☕ **நிகழ்ச்சி இடத்துல சாப்பாடும் டீயும் தரப்படும்** - அது உங்க ₹${FEE} பதிவுக் கட்டணத்துலயே சேர்ந்தது, தனியா எதுவும் கட்ட வேண்டாம். பசியோடும் பாட்டோடும் வாங்க! 🎤`,
        next: ["fee", "parking", "dress_code"]
    },

    {
        id: "dress_code",
        boost: 2,
        keys: ["dress", "dress code", "dresscode", "costume", "outfit", "clothes", "clothing", "what to wear", "wear", "shorts", "lungi", "lungis", "attire", "உடை", "டிரஸ்", "ஆடை", "லுங்கி", "என்ன போடணும்", "enna dress"],
        en: "Any neat and appropriate outfit is perfect 👔👗\n• **Men:** full-length pants please - no shorts or lungis\n• **Women:** decent clothing\n\nCome dressed to shine on stage! ✨",
        ta: "சுத்தமான, பொருத்தமான எந்த உடையும் போதும் 👔👗\n• **ஆண்கள்:** முழு பேண்ட் அணியுங்க - ஷார்ட்ஸ், லுங்கி வேண்டாம்\n• **பெண்கள்:** கண்ணியமான உடை\n\nமேடையில ஜொலிக்க ரெடியா வாங்க! ✨",
        next: ["event", "parking"]
    },

    {
        id: "walk_in",
        keys: ["walk in", "walk-in", "walkin", "on the spot", "event day register", "direct", "without registering", "cash"],
        en: "If you haven't registered online, talk to the team at the event - they can add you as a walk-in on the day and you pay the fee in cash there. Registering online beforehand is better though, so you get your song choices and partners sorted early 😉",
        ta: "ஆன்லைன்ல பதிவு செய்யலைனா, நிகழ்ச்சியில டீமிடம் பேசுங்க - அன்னைக்கே walk-in-ஆ சேர்த்து, அங்கேயே பணமா கட்டணம் வாங்கிக்குவாங்க. ஆனா முன்னாடியே ஆன்லைன்ல பதிவு செஞ்சா பாடல் தேர்வும் ஜோடியும் சீக்கிரம் முடிவாகும் 😉",
        next: ["join", "event"]
    },

    {
        id: "install",
        keys: ["install", "app", "download app", "home screen", "add to home screen", "play store", "android app", "iphone app", "ஆப்"],
        en: "No Play Store needed! 📲 On the home page tap **Install App** (Android / Chrome). On iPhone, open the site in Safari → Share → **Add to Home Screen**. Then Beats Infinity opens like a normal app.",
        ta: "Play Store தேவையில்லை! 📲 முகப்புப் பக்கத்துல **Install App** அழுத்துங்க (Android / Chrome). iPhone-ல Safari-ல சைட் திறந்து → Share → **Add to Home Screen**. அப்புறம் சாதாரண ஆப் மாதிரி திறக்கும்.",
        next: ["login"]
    },

    {
        id: "contact",
        keys: ["contact", "phone number", "call", "whatsapp", "instagram", "email", "talk to someone", "human", "admin", "support", "help desk", "customer care", "தொடர்பு", "அழைக்க", "போன்"],
        en: `You can reach the team here 📞\n• WhatsApp: ${CONTACT.whatsapp}\n• Call: ${CONTACT.phone}\n• Instagram: ${CONTACT.instagram}\n• Email: ${CONTACT.email}\n\nOr ask me - if I don't know, I'll send your question to them.`,
        ta: `டீமை இங்கே தொடர்பு கொள்ளலாம் 📞\n• WhatsApp: ${CONTACT.whatsapp}\n• அழைக்க: ${CONTACT.phone}\n• Instagram: ${CONTACT.instagram}\n• Email: ${CONTACT.email}\n\nஇல்லனா என்னிடமே கேளுங்க - தெரியலைனா அவங்களுக்கு அனுப்பிடுவேன்.`,
        go: [{ href: CONTACT.whatsappLink, en: "WhatsApp the team", ta: "டீமுக்கு WhatsApp" }],
        next: ["event"]
    },

    {
        id: "gallery",
        keys: ["photos", "gallery", "pictures", "videos", "past events", "previous event", "journey", "படங்கள்", "போட்டோ"],
        en: "Photos from our past events are on the **Gallery** page 📸 - and our story is on the **About** page.",
        ta: "முந்தைய நிகழ்ச்சிகளின் படங்கள் **Gallery** பக்கத்துல இருக்கு 📸 - எங்க கதை **About** பக்கத்துல.",
        go: [{ to: "/gallery", en: "Open Gallery", ta: "Gallery திற" }]
    }

];

// Things Mr.Brain must never guess about: a question mentioning
// any of these goes to the team, even if it also says "venue" etc.
TOPICS.push({
    id: "ask_team",
    escalate: true,
    boost: 2,
    keys: [
        "bring", "friend", "friends", "family", "guest pass", "audience ticket",
        "kids", "children", "child", "accompany", "rehearsal", "practice session", "karaoke track", "minus track",
        "running order", "order of singing", "singing order", "sequence", "who sings first", "my turn", "certificate", "prize",
        "award", "photo of me", "video of me", "recording", "sponsor", "volunteer", "partnership", "job",
        "நண்பர்", "குழந்தை", "பரிசு"
    ],
    en: "",
    ta: ""
});

// The first suggestions shown when Mr.Brain opens
export const STARTERS = ["join", "add_songs", "payment", "event", "forgot_pin"];

// Short chip labels for each topic
export const CHIP_LABELS = {
    greeting: { en: "Say hi 👋", ta: "வணக்கம் 👋" },
    about: { en: "What is Beats Infinity?", ta: "Beats Infinity என்ன?" },
    join: { en: "How do I join?", ta: "எப்படி சேருவது?" },
    login: { en: "How to log in", ta: "எப்படி login பண்றது?" },
    forgot_pin: { en: "I forgot my PIN", ta: "PIN மறந்துட்டேன்" },
    quick_login: { en: "Quick Login", ta: "Quick Login" },
    add_songs: { en: "How to add my songs", ta: "பாடல்கள் சேர்ப்பது எப்படி?" },
    available_songs: { en: "Available Songs", ta: "Available Songs" },
    solo: { en: "Solo songs", ta: "சோலோ பாடல்" },
    star: { en: "⭐ Preferred songs", ta: "⭐ பிடித்த பாடல்கள்" },
    change_songs: { en: "Change a song", ta: "பாடல் மாற்ற" },
    fee: { en: "How much is the fee?", ta: "கட்டணம் எவ்வளவு?" },
    payment: { en: "How do I pay?", ta: "பணம் செலுத்துவது எப்படி?" },
    payment_pending: { en: "Payment still Pending", ta: "பணம் இன்னும் Pending" },
    wallet: { en: "Wallet & refunds", ta: "Wallet & திருப்பித் தருதல்" },
    pairing: { en: "Who's my duet partner?", ta: "என் ஜோடி யார்?" },
    event: { en: "Venue, date & time", ta: "இடம், தேதி, நேரம்" },
    parking: { en: "Parking", ta: "பார்க்கிங்" },
    food: { en: "Food & tea", ta: "சாப்பாடு & டீ" },
    dress_code: { en: "Dress code", ta: "உடை விதிமுறை" },
    seats: { en: "Seats left?", ta: "இடங்கள் இருக்கா?" },
    walk_in: { en: "Walk-in on the day", ta: "அன்னைக்கே சேரலாமா?" },
    install: { en: "Install the app", ta: "ஆப் நிறுவ" },
    contact: { en: "Contact the team", ta: "டீமை தொடர்பு கொள்ள" },
    gallery: { en: "Photos", ta: "படங்கள்" },
    whoami: { en: "Who are you?", ta: "நீ யார்?" },
    thanks: { en: "Thanks!", ta: "நன்றி!" },
    duplicate: { en: "\"Similar song exists\"", ta: "\"Similar song\" செய்தி" }
};
