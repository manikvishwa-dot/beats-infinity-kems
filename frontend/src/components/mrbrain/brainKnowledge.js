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
            ? "அடுத்த event பத்தி இன்னும் announce பண்ணலை - சீக்கிரம் Events page-ல வரும்! 🎶"
            : "The next event hasn't been announced yet - keep an eye on the Events page, it'll be up soon! 🎶";
    }
    const date = formatEventDate(event.event_date, lang);
    const time = formatEventTime(event.event_time, lang);
    if (lang === "ta") {
        return [
            `நம்ம அடுத்த event **${event.name}** 🎤`,
            date && `📅 தேதி: ${date}`,
            time && `⏰ நேரம்: ${time}`,
            `📍 இடம்: ${event.venue || "சீக்கிரம் சொல்றோம்"}`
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
    en: ["Sure! ", "Happy to help! 😊 ", "Good question! ", "Of course! ", "Here you go! "],
    ta: ["கண்டிப்பா! ", "சொல்றேன்! 😊 ", "நல்ல கேள்வி! ", "ஓகே! ", "இதோ பாருங்க! "]
};

// ---------- topics ----------

export const TOPICS = [

    {
        id: "greeting",
        noOpener: true,
        keys: ["hi", "hello", "hey", "hai", "hii", "good morning", "good evening", "vanakkam", "வணக்கம்", "ஹாய்", "ஹலோ"],
        en: ctx => `Hi${ctx.singer?.firstName ? ` ${ctx.singer.firstName}` : ""}! 👋 I'm Mr.Brain, your Beats Infinity buddy. Ask me anything - joining, adding your songs, payment, or event details. You can type or tap the 🎤 and just talk to me!`,
        ta: ctx => `வணக்கம்${ctx.singer?.firstName ? ` ${ctx.singer.firstName}` : ""}! 👋 நான் தான் Mr.Brain, உங்க Beats Infinity friend. Join பண்றது, songs add பண்றது, payment, event details - எது வேணும்னாலும் கேளுங்க. Type பண்ணுங்க, இல்லனா 🎤 தட்டி பேசுங்க!`,
        next: ["join", "add_songs", "event"]
    },

    {
        id: "thanks",
        noOpener: true,
        keys: ["thanks", "thank you", "thank u", "thx", "tq", "super", "great", "awesome", "nandri", "நன்றி", "சூப்பர்"],
        en: ["You're welcome! 🎶 Anything else I can help with?", "Anytime! 😊 Happy singing!", "Glad I could help! Shout if you need anything else 🎤"],
        ta: ["Welcome! 🎶 வேற ஏதாவது வேணுமா?", "எப்போ வேணும்னாலும் கேளுங்க! 😊 Happy singing!", "Help பண்ண முடிஞ்சதுல சந்தோஷம்! 🎤"]
    },

    {
        id: "whoami",
        noOpener: true,
        keys: ["who are you", "your name", "are you a bot", "are you human", "robot", "mr brain", "mrbrain", "brain", "நீ யார்", "நீங்க யார்", "பிரெயின்"],
        en: "I'm Mr.Brain 🧠 - Beats Infinity's helper. I know my way around this website and our events. If I ever don't know something, I'll pass your question to the team and they'll WhatsApp you.",
        ta: "நான் Mr.Brain 🧠 - Beats Infinity-யோட helper. இந்த website பத்தியும் நம்ம events பத்தியும் எனக்கு நல்லா தெரியும். எனக்கு தெரியாத கேள்வினா team-க்கு அனுப்பிடுவேன் - அவங்க உங்களுக்கு WhatsApp-ல பதில் சொல்லுவாங்க."
    },

    {
        id: "about",
        keys: ["what is beats infinity", "about beats infinity", "beats infinity", "karaoke", "what do you do", "who are beats infinity", "community", "பீட்ஸ் இன்பினிட்டி", "என்ன இது"],
        en: "Beats Infinity is a singing community 🎤 - we host live karaoke events where singers perform duets and solos together. You join once on this website, pick your songs, pay the registration fee, and our team pairs you with duet partners for the event.",
        ta: "Beats Infinity ஒரு singers community 🎤 - live karaoke events நடத்துறோம், அதுல எல்லாரும் duets, solos பாடுவாங்க. இந்த website-ல ஒரு தடவை join பண்ணி, உங்க songs select பண்ணி, fee கட்டிட்டா போதும் - நம்ம team உங்களுக்கு duet partner-ஐ set பண்ணிடுவாங்க.",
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
        ta: "Join பண்ண 2 நிமிஷம் தான் ஆகும்:\n1️⃣ Website மேல இருக்குற **Join Beats ∞ Infinity**-ஐ தட்டுங்க\n2️⃣ உங்க 10 digit mobile number போடுங்க\n3️⃣ Screen-ல வர்ற 6 digit OTP-ஐ type பண்ணுங்க\n4️⃣ ஒரு 4 digit PIN வெச்சுக்கோங்க (இனிமே login பண்ண இது தான்)\n5️⃣ பேர், பிறந்த தேதி, gender போடுங்க - அவ்ளோ தான்! 🎉\n\nஅப்புறம் நேரா உங்க dashboard-க்கு போயிடும், அங்கே songs add பண்ணலாம்.",
        shots: [
            { src: "/mr-brain/shots/join-1-mobile.jpg", en: "Step 1-2: enter your mobile number", ta: "Step 1-2: mobile number போடுங்க" },
            { src: "/mr-brain/shots/join-2-otp.jpg", en: "Step 3: type the OTP", ta: "Step 3: OTP type பண்ணுங்க" },
            { src: "/mr-brain/shots/join-3-pin.jpg", en: "Step 4: create your 4-digit PIN", ta: "Step 4: 4 digit PIN வெச்சுக்கோங்க" },
            { src: "/mr-brain/shots/join-4-details.jpg", en: "Step 5: your name, date of birth, gender", ta: "Step 5: பேர், பிறந்த தேதி, gender" }
        ],
        go: [{ to: "/singer-registration", en: "Join now", ta: "இப்போவே join பண்ணுங்க" }],
        next: ["add_songs", "login", "fee"]
    },

    {
        id: "login",
        keys: ["login", "log in", "sign in", "signin", "how to login", "cant login", "can't login", "unable to login", "login panna", "login aagala", "உள்நுழை", "லாகின்"],
        en: "To log in, tap **Login**, enter your registered mobile number and your 4-digit PIN, then tap **LOGIN**. 🔐\n\nTip: on your own phone you can turn on **Quick Login** to use your fingerprint or face next time.",
        ta: "Login பண்ண **Login**-ஐ தட்டி, register பண்ண mobile number-உம் 4 digit PIN-உம் போட்டு **LOGIN** அழுத்துங்க. 🔐\n\nTip: உங்க சொந்த phone-ல **Quick Login** on பண்ணிட்டா, அடுத்த தடவை fingerprint இல்லனா face வெச்சே login ஆயிடலாம்.",
        shots: [{ src: "/mr-brain/shots/login.jpg", en: "Mobile number + 4-digit PIN, then LOGIN", ta: "Mobile number + 4 digit PIN, அப்புறம் LOGIN" }],
        go: [{ to: "/login", en: "Open Login", ta: "Login open பண்ணுங்க" }],
        next: ["forgot_pin", "quick_login"]
    },

    {
        id: "forgot_pin",
        keys: ["forgot", "forget", "forgot pin", "forget pin", "forgot password", "reset pin", "change pin", "new pin", "lost pin", "pin marandhuten", "pin maranthuten", "pin marandhu", "pin மறந்து", "பின் மறந்து", "மறந்துவிட்டேன்", "மறந்துட்டேன்"],
        en: "No worries, happens to everyone! 😅\n1️⃣ On the Login page tap **🔑 Forgot PIN?**\n2️⃣ Enter your registered mobile number and your date of birth\n3️⃣ Type the OTP that's shown\n4️⃣ Set a new 4-digit PIN and confirm it\n\nIf your date of birth doesn't match, message the team and they'll sort it out.",
        ta: "Tension வேண்டாம், எல்லாருக்கும் நடக்குறது தான்! 😅\n1️⃣ Login page-ல **🔑 Forgot PIN?** தட்டுங்க\n2️⃣ Register பண்ண mobile number-உம் பிறந்த தேதியும் போடுங்க\n3️⃣ வர்ற OTP-ஐ type பண்ணுங்க\n4️⃣ புது 4 digit PIN வெச்சு, இன்னொரு தடவை confirm பண்ணுங்க\n\nபிறந்த தேதி match ஆகலைனா team-க்கு ஒரு message போடுங்க, அவங்க சரி பண்ணிடுவாங்க.",
        shots: [{ src: "/mr-brain/shots/forgot-pin.jpg", en: "Mobile number + date of birth to get an OTP", ta: "Mobile number + பிறந்த தேதி போட்டா OTP வரும்" }],
        go: [{ to: "/login", en: "Open Login", ta: "Login open பண்ணுங்க" }],
        next: ["login", "contact"]
    },

    {
        id: "quick_login",
        keys: ["quick login", "fingerprint", "face id", "face unlock", "passkey", "biometric", "without pin", "கைரேகை"],
        en: "**Quick Login** lets you log in with your fingerprint, face or screen lock instead of typing your PIN 👆\nTo set it up: on the Login page enter your mobile number and PIN, then tap **Quick Login** and follow your phone's prompt. Next time, just tap **Quick Login as <your name>**.",
        ta: "**Quick Login** on பண்ணிட்டா, PIN type பண்ணாமலே fingerprint, face இல்லனா screen lock வெச்சு login ஆகலாம் 👆\nSet பண்ண: Login page-ல mobile number-உம் PIN-உம் போட்டு, **Quick Login** தட்டி, phone சொல்ற மாதிரி பண்ணுங்க. அடுத்த தடவை **Quick Login as <உங்க பேர்>** தட்டுனா போதும்.",
        next: ["login"]
    },

    {
        id: "add_songs",
        keys: [
            "add song", "add songs", "register songs", "register song", "song register", "select songs", "choose songs", "pick songs",
            "how many songs", "my songs", "song list", "submit songs", "song selection", "duet", "duets", "6 songs", "six songs",
            "paatu", "pattu", "paattu", "song eppadi", "songs add", "பாடல்", "பாட்டு", "பாடல்கள்", "சேர்ப்பது"
        ],
        en: ctx => `Here's how to add your songs 🎵\n1️⃣ Log in and open **My Songs** on your dashboard\n2️⃣ Add **6 duet songs** - type the song name and movie under **Add a Song**, then tap **Add to my duet songs**\n3️⃣ You can also pick up to **${ctx.singer?.gender === "female" ? "5" : ctx.singer?.gender === "male" ? "3" : "5 (women) or 3 (men)"}** of them from **Available Songs for Pairing** (songs other singers chose)\n${ctx.singer?.gender === "female" ? "" : "4️⃣ Male singers can add **1 solo** too (optional)\n"}⭐ Star up to 2 songs you'd love most\n✅ When all 6 are in, tap **Proceed to Payment**\n\nMore choices help us find you the best duet partners!`,
        ta: ctx => `Songs add பண்றது இப்படி 🎵\n1️⃣ Login பண்ணி dashboard-ல **My Songs** open பண்ணுங்க\n2️⃣ **6 duet songs** add பண்ணணும் - **Add a Song**-ல பாட்டு பேரும் படம் பேரும் type பண்ணி **Add to my duet songs** தட்டுங்க\n3️⃣ அதுல **${ctx.singer?.gender === "female" ? "5" : ctx.singer?.gender === "male" ? "3" : "5 (பெண்கள்) / 3 (ஆண்கள்)"}** வரைக்கும் **Available Songs for Pairing**-ல இருந்து (மத்த singers select பண்ண songs) எடுத்துக்கலாம்\n${ctx.singer?.gender === "female" ? "" : "4️⃣ Male singers **1 solo**-வும் add பண்ணலாம் (விருப்பம் இருந்தா)\n"}⭐ ரொம்ப பிடிச்ச 2 songs-க்கு star போடுங்க\n✅ 6-உம் add ஆனதும் **Proceed to Payment** தட்டுங்க\n\nநிறைய choice குடுத்தா நல்ல duet partner கிடைக்க chance அதிகம்!`,
        shots: [
            { src: "/mr-brain/shots/songs-add.jpg", en: "Type the song and movie under Add a Song", ta: "Add a Song-ல பாட்டு, படம் type பண்ணுங்க" },
            { src: "/mr-brain/shots/songs-list.jpg", en: "Your songs, the ⭐ star and Proceed to Payment", ta: "உங்க songs, ⭐ star, Proceed to Payment" }
        ],
        go: [{ to: "/singer-dashboard", en: "Go to My Songs", ta: "My Songs-க்கு போங்க" }],
        next: ["available_songs", "solo", "payment"]
    },

    {
        id: "available_songs",
        keys: ["available songs", "available songs for pairing", "song pool", "pool", "other singers songs", "already selected", "already selected by different singer", "select from available", "approval", "awaiting approval", "awaiting team approval"],
        en: ctx => `**Available Songs for Pairing** shows songs other singers have chosen (without their names) 🎶 Tap **Select This Song** on one and it joins your 6 duets - you can pick up to **${ctx.singer?.gender === "female" ? "5" : ctx.singer?.gender === "male" ? "3" : "5 (women) or 3 (men)"}** this way.\n• Picks show *awaiting team approval* until the team confirms\n• **Already Selected by Different Singer** means someone else took it\n• Other singers' songs appear only after they tap Proceed to Payment, so check back later if the list is short.`,
        ta: ctx => `**Available Songs for Pairing**-ல மத்த singers select பண்ண songs தெரியும் (அவங்க பேர் வராது) 🎶 பிடிச்ச ஒண்ணுல **Select This Song** தட்டுனா அது உங்க 6 duets-ல சேந்துடும் - இப்படி **${ctx.singer?.gender === "female" ? "5" : ctx.singer?.gender === "male" ? "3" : "5 (பெண்கள்) / 3 (ஆண்கள்)"}** வரைக்கும் எடுக்கலாம்.\n• Team confirm பண்ற வரைக்கும் *awaiting team approval*-னு காட்டும்\n• **Already Selected by Different Singer**-னா வேற யாரோ எடுத்துட்டாங்க\n• மத்தவங்க Proceed to Payment தட்டுன அப்புறம் தான் அவங்க songs இங்கே வரும் - list கம்மியா இருந்தா கொஞ்ச நேரம் கழிச்சு பாருங்க.`,
        shots: [{ src: "/mr-brain/shots/songs-available.jpg", en: "Tap Select This Song on one you like", ta: "பிடிச்ச பாட்டுல Select This Song தட்டுங்க" }],
        go: [{ to: "/singer-dashboard", en: "Go to My Songs", ta: "My Songs-க்கு போங்க" }],
        next: ["add_songs", "pairing"]
    },

    {
        id: "solo",
        keys: ["solo", "solo song", "sing alone", "single song", "சோலோ", "தனியா"],
        en: "Male singers can add **1 solo song** - it's optional 🎤 Under **Add a Song**, switch to **Solo (optional)**, type the song and tap **Add as my solo**. Solos aren't paired with anyone. (Female singers sing duets only at the moment.)",
        ta: "Male singers **1 solo song** add பண்ணலாம் - கட்டாயம் இல்ல 🎤 **Add a Song**-ல **Solo (optional)** select பண்ணி, பாட்டு type பண்ணி **Add as my solo** தட்டுங்க. Solo-க்கு partner கிடையாது. (இப்போதைக்கு female singers-க்கு duets மட்டும் தான்.)",
        next: ["add_songs"]
    },

    {
        id: "star",
        keys: ["star", "preferred", "favourite", "favorite", "priority", "top priority", "ஸ்டார்", "பிடித்த"],
        en: "Tap the ☆ next to a duet to make it ⭐ **preferred** - you can star up to **2**. It tells the team which songs you'd love most when pairing. Tap again to remove it. Already submitted and forgot? Open **My Songs** again - you can still star them there.",
        ta: "Duet பக்கத்துல இருக்குற ☆-ஐ தட்டுனா அது ⭐ **preferred** ஆயிடும் - **2** songs-க்கு star போடலாம். Pairing பண்ணும் போது உங்களுக்கு எந்த பாட்டு ரொம்ப பிடிக்கும்னு team-க்கு தெரியும். திரும்ப தட்டுனா star போயிடும். Songs submit பண்ணிட்டு star போட மறந்துட்டீங்களா? திரும்ப **My Songs** open பண்ணி இப்பவும் star போடலாம்.",
        next: ["add_songs"]
    },

    {
        id: "change_songs",
        keys: ["change song", "change my song", "remove song", "delete song", "edit song", "replace song", "wrong song", "modify", "song maathanum", "song mathanum", "மாற்ற", "நீக்க"],
        en: "Before you tap **Proceed to Payment**, you can remove a song (✕ next to it) and add another. Once you've proceeded, your selection is locked 🔒 - if you really need a change after that, ask the team and they'll help.",
        ta: "**Proceed to Payment** தட்டுறதுக்கு முன்னாடி, பாட்டு பக்கத்துல ✕ தட்டி எடுத்துட்டு வேற பாட்டு add பண்ணலாம். Proceed பண்ணிட்டா list lock ஆயிடும் 🔒 - அதுக்கப்புறம் கண்டிப்பா மாத்தணும்னா team-கிட்ட கேளுங்க, help பண்ணுவாங்க.",
        next: ["contact", "add_songs"]
    },

    {
        id: "duplicate",
        keys: ["similar song", "already exists", "song exists", "different song", "duplicate", "same song", "catalogue"],
        en: "If you see *\"A similar song already exists\"*, the site is just checking you don't add the same song twice with a different spelling. If it really is a different song (say, same name from another movie), confirm it and it'll be added.",
        ta: "*\"A similar song already exists\"*-னு வந்தா, ஒரே பாட்டை வேற spelling-ல ரெண்டு தடவை add பண்ணாம இருக்க site check பண்ணுது, அவ்ளோ தான். நிஜமாவே வேற பாட்டுனா (உதாரணமா வேற படத்துல அதே பேர்), confirm பண்ணுங்க - add ஆயிடும்.",
        next: ["add_songs"]
    },

    {
        id: "fee",
        keys: ["fee", "fees", "cost", "price", "how much", "charges", "amount", "registration fee", "evlo", "evvalavu", "panam evlo", "கட்டணம்", "எவ்வளவு", "விலை"],
        en: ctx => `The registration fee is **₹${FEE}** per event 💳 - a one-time fee that covers all your songs for that event, plus food and tea at the venue 🍽️☕${ctx.walletNote ? `\n${ctx.walletNote.en}` : ""}`,
        ta: ctx => `Registration fee ஒரு event-க்கு **₹${FEE}** தான் 💳 - அந்த event-ல உங்க எல்லா songs-க்கும் சேர்த்து ஒரே fee, venue-ல சாப்பாடும் டீயும் இதுலயே அடங்கும் 🍽️☕${ctx.walletNote ? `\n${ctx.walletNote.ta}` : ""}`,
        next: ["payment", "wallet"]
    },

    {
        id: "payment",
        keys: ["payment", "pay", "how to pay", "upi", "gpay", "google pay", "phonepe", "paytm", "qr", "qr code", "scan", "proceed to payment", "i have made the payment", "pay panna", "eppadi pay", "panam kattanum", "பணம்", "செலுத்த", "கட்ட"],
        en: `Paying is easy 💳\n1️⃣ After adding your songs, tap **Proceed to Payment** and confirm\n2️⃣ Scan the QR code with any UPI app (GPay, PhonePe, Paytm…) and pay **₹${FEE}**\n3️⃣ Come back and tap **I HAVE MADE THE PAYMENT**\n\nIt shows **Pending** until our admin checks it, then turns **Paid** ✅ Please don't pay twice!`,
        ta: `Payment பண்றது ரொம்ப easy 💳\n1️⃣ Songs add பண்ணதும் **Proceed to Payment** தட்டி confirm பண்ணுங்க\n2️⃣ GPay, PhonePe, Paytm - எந்த UPI app-லயும் QR-ஐ scan பண்ணி **₹${FEE}** கட்டுங்க\n3️⃣ திரும்ப வந்து **I HAVE MADE THE PAYMENT** தட்டுங்க\n\nAdmin check பண்ற வரைக்கும் **Pending**-னு காட்டும், அப்புறம் **Paid** ✅ ஆயிடும். ப்ளீஸ், ரெண்டு தடவை கட்டிடாதீங்க!`,
        shots: [
            { src: "/mr-brain/shots/payment-qr.jpg", en: "Scan the QR with any UPI app", ta: "எந்த UPI app-லயும் QR scan பண்ணுங்க" },
            { src: "/mr-brain/shots/payment-done.jpg", en: "Then tap I HAVE MADE THE PAYMENT", ta: "அப்புறம் I HAVE MADE THE PAYMENT தட்டுங்க" }
        ],
        go: [{ to: "/singer-dashboard", en: "Go to my dashboard", ta: "Dashboard-க்கு போங்க" }],
        next: ["payment_pending", "wallet"]
    },

    {
        id: "payment_pending",
        keys: ["pending", "payment", "payment pending", "not confirmed", "verify payment", "payment status", "still pending", "when confirmed", "confirmed", "not verified", "paid but", "payment not updated", "pending la iruku", "இன்னும் பெண்டிங்"],
        en: "**Pending** just means our admin hasn't matched your payment yet - they check every payment by hand 🧾 It turns **Paid** as soon as they've checked it. Please don't pay again. If it's taking long, tell the team and share your UPI transaction ID.",
        ta: "**Pending**-னா admin இன்னும் உங்க payment-ஐ check பண்ணலைனு அர்த்தம் - ஒவ்வொரு payment-ஐயும் அவங்களே பாத்து confirm பண்றாங்க 🧾 Check பண்ணதும் **Paid** ஆயிடும். திரும்ப கட்ட வேண்டாம். ரொம்ப நேரம் ஆனா, உங்க UPI transaction ID-ஓட team-க்கு சொல்லுங்க.",
        next: ["contact"]
    },

    {
        id: "wallet",
        keys: ["wallet", "refund", "money back", "balance", "credit", "cancel", "can't attend", "cannot attend", "not coming", "absent", "வாலட்", "திருப்பி", "வர முடியாது"],
        en: "If the team gives you a refund (for example when you couldn't attend), it goes into your **wallet** 👛 on your dashboard. Your wallet pays towards your next event automatically - if it covers the whole fee you won't need to pay at all. Wallet money doesn't expire, but it can't be withdrawn as cash. Refund decisions are made by the team.",
        ta: "Team உங்களுக்கு refund குடுத்தா (உதாரணமா நீங்க வர முடியாம போனா), அது உங்க dashboard-ல **wallet**-க்கு 👛 வந்துடும். அடுத்த event fee-ல அது தானாவே கழிஞ்சுடும் - முழு fee-க்கும் wallet-ல பணம் இருந்தா ஒரு ரூபா கூட கட்ட வேண்டாம். Wallet பணம் expire ஆகாது, ஆனா cash-ஆ எடுக்க முடியாது. Refund பத்தி team தான் முடிவு பண்ணுவாங்க.",
        next: ["fee", "contact"]
    },

    {
        id: "pairing",
        keys: ["pairing", "partner", "duet partner", "who will i sing with", "pair", "paired", "jodi", "partner yaar", "pairing status", "final list", "ஜோடி", "யாருடன்"],
        en: "Once your songs are in and payment is confirmed, our team pairs you with duet partners who chose the same songs 💑🎶 You'll see who you're singing with under **Pairing Status** on your dashboard once it's ready. Your ⭐ starred songs get extra attention!",
        ta: "உங்க songs add ஆகி, payment confirm ஆனதும், அதே songs select பண்ணவங்களோட நம்ம team duet partner set பண்ணுவாங்க 💑🎶 Ready ஆனதும் dashboard-ல **Pairing Status**-ல யாரோட பாடப் போறீங்கனு தெரியும். ⭐ star போட்ட songs-க்கு கொஞ்சம் extra கவனம் கிடைக்கும்!",
        go: [{ to: "/singer-dashboard", en: "Open my dashboard", ta: "Dashboard open பண்ணுங்க" }],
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
        ta: ctx => `${eventLine(ctx.event, "ta")}\n\nமுழு details Events page-ல இருக்கு.`,
        go: [{ to: "/events", en: "Open Events", ta: "Events open பண்ணுங்க" }],
        next: ["parking", "food", "dress_code"]
    },

    {
        id: "seats",
        keys: ["seats", "seat", "slots", "spots", "full", "housefull", "available seats", "how many singers", "seats left", "இருக்கை", "இடம் இருக்கா"],
        en: ctx => ctx.event?.max_seats
            ? `${ctx.event.filled_seats || 0} of ${ctx.event.max_seats} seats are filled for **${ctx.event.name}** 🎟️ ${Number(ctx.event.filled_seats || 0) >= Number(ctx.event.max_seats) ? "It's full right now - message the team and they'll guide you." : "Join soon to grab yours!"}`
            : "Seat numbers for the next event haven't been posted yet - check the Events page soon 🎟️",
        ta: ctx => ctx.event?.max_seats
            ? `**${ctx.event.name}**-க்கு ${ctx.event.max_seats} seats-ல ${ctx.event.filled_seats || 0} fill ஆயிடுச்சு 🎟️ ${Number(ctx.event.filled_seats || 0) >= Number(ctx.event.max_seats) ? "இப்போ full ஆயிடுச்சு - team-க்கு message பண்ணுங்க, அவங்க சொல்லுவாங்க." : "சீக்கிரம் join பண்ணி உங்க seat-ஐ புடிச்சுக்கோங்க!"}`
            : "அடுத்த event-க்கு seats details இன்னும் வரலை - Events page-ஐ பாத்துட்டே இருங்க 🎟️",
        go: [{ to: "/events", en: "Open Events", ta: "Events open பண்ணுங்க" }],
        next: ["join", "event"]
    },

    {
        id: "parking",
        boost: 2,
        keys: ["parking", "park", "parked", "park my", "bike", "bikes", "two wheeler", "scooter", "car", "cars", "vehicle", "பார்க்கிங்", "வண்டி", "பைக்", "கார்"],
        en: "Parking is easy 🏍️🚗\n• **Bikes** can be parked in front of the premises\n• **Cars** can be parked on the road",
        ta: "Parking-க்கு கவலையே வேண்டாம் 🏍️🚗\n• **Bike**-ஐ venue முன்னாடியே நிறுத்தலாம்\n• **Car**-ஐ road-ல நிறுத்திக்கலாம்",
        next: ["event", "dress_code"]
    },

    {
        id: "food",
        boost: 2,
        keys: ["food", "foods", "snacks", "snack", "dinner", "lunch", "meal", "meals", "eat", "tea", "refreshments", "food provided", "is food included", "sapadu", "saapadu", "tiffin", "சாப்பாடு", "உணவு", "டீ", "சிற்றுண்டி"],
        en: `Yes! 🍽️☕ **Food and tea are provided at the venue** - it's all included in your ₹${FEE} registration fee, so you don't need to pay anything extra. Just come hungry and ready to sing! 🎤`,
        ta: `ஆமா! 🍽️☕ **Venue-லயே சாப்பாடும் டீயும் உண்டு** - அது உங்க ₹${FEE} fee-லயே அடங்கும், extra-வா ஒண்ணும் கட்ட வேண்டாம். நல்லா சாப்பிட்டு, ஜாலியா பாடுங்க! 🎤`,
        next: ["fee", "parking", "dress_code"]
    },

    {
        id: "dress_code",
        boost: 2,
        keys: ["dress", "dress code", "dresscode", "costume", "outfit", "clothes", "clothing", "what to wear", "wear", "shorts", "lungi", "lungis", "attire", "உடை", "டிரஸ்", "ஆடை", "லுங்கி", "என்ன போடணும்", "enna dress"],
        en: "Any neat and appropriate outfit is perfect 👔👗\n• **Men:** full-length pants please - no shorts or lungis\n• **Women:** decent clothing\n\nCome dressed to shine on stage! ✨",
        ta: "நீட்டா, decent-ஆ இருக்குற எந்த dress-உம் OK 👔👗\n• **ஆண்கள்:** full pant போட்டு வாங்க - shorts, லுங்கி வேண்டாம்\n• **பெண்கள்:** decent-ஆன dress\n\nStage-ல ஜொலிக்க ready-ஆ வாங்க! ✨",
        next: ["event", "parking"]
    },

    {
        id: "walk_in",
        keys: ["walk in", "walk-in", "walkin", "on the spot", "event day register", "direct", "without registering", "cash"],
        en: "If you haven't registered online, talk to the team at the event - they can add you as a walk-in on the day and you pay the fee in cash there. Registering online beforehand is better though, so you get your song choices and partners sorted early 😉",
        ta: "Online-ல register பண்ணலைனா, event அன்னைக்கு team-கிட்ட பேசுங்க - அங்கேயே walk-in-ஆ சேர்த்துக்குவாங்க, fee-ஐ அங்கேயே cash-ஆ கட்டலாம். ஆனா முன்னாடியே online-ல register பண்ணிட்டா songs-உம் partner-உம் சீக்கிரம் fix ஆயிடும் 😉",
        next: ["join", "event"]
    },

    {
        id: "install",
        keys: ["install", "app", "download app", "home screen", "add to home screen", "play store", "android app", "iphone app", "ஆப்"],
        en: "No Play Store needed! 📲 On the home page tap **Install App** (Android / Chrome). On iPhone, open the site in Safari → Share → **Add to Home Screen**. Then Beats Infinity opens like a normal app.",
        ta: "Play Store தேவையே இல்ல! 📲 Home page-ல **Install App** தட்டுங்க (Android / Chrome). iPhone-னா Safari-ல site-ஐ open பண்ணி → Share → **Add to Home Screen**. அப்புறம் சாதாரண app மாதிரியே open ஆகும்.",
        next: ["login"]
    },

    {
        id: "contact",
        keys: ["contact", "phone number", "call", "whatsapp", "instagram", "email", "talk to someone", "human", "admin", "support", "help desk", "customer care", "தொடர்பு", "அழைக்க", "போன்"],
        en: `You can reach the team here 📞\n• WhatsApp: ${CONTACT.whatsapp}\n• Call: ${CONTACT.phone}\n• Instagram: ${CONTACT.instagram}\n• Email: ${CONTACT.email}\n\nOr ask me - if I don't know, I'll send your question to them.`,
        ta: `Team-ஐ இப்படி contact பண்ணலாம் 📞\n• WhatsApp: ${CONTACT.whatsapp}\n• Call: ${CONTACT.phone}\n• Instagram: ${CONTACT.instagram}\n• Email: ${CONTACT.email}\n\nஇல்லனா என்கிட்டயே கேளுங்க - எனக்கு தெரியலைனா அவங்களுக்கு அனுப்பிடுவேன்.`,
        go: [{ href: CONTACT.whatsappLink, en: "WhatsApp the team", ta: "Team-க்கு WhatsApp பண்ணுங்க" }],
        next: ["event"]
    },

    {
        id: "gallery",
        keys: ["photos", "gallery", "pictures", "videos", "past events", "previous event", "journey", "படங்கள்", "போட்டோ"],
        en: "Photos from our past events are on the **Gallery** page 📸 - and our story is on the **About** page.",
        ta: "முந்தைய events photos எல்லாம் **Gallery** page-ல இருக்கு 📸 - நம்ம கதை **About** page-ல.",
        go: [{ to: "/gallery", en: "Open Gallery", ta: "Gallery open பண்ணுங்க" }]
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
    about: { en: "What is Beats Infinity?", ta: "Beats Infinity-னா என்ன?" },
    join: { en: "How do I join?", ta: "எப்படி join பண்றது?" },
    login: { en: "How to log in", ta: "எப்படி login பண்றது?" },
    forgot_pin: { en: "I forgot my PIN", ta: "PIN மறந்துட்டேன்" },
    quick_login: { en: "Quick Login", ta: "Quick Login" },
    add_songs: { en: "How to add my songs", ta: "Songs எப்படி add பண்றது?" },
    available_songs: { en: "Available Songs", ta: "Available Songs" },
    solo: { en: "Solo songs", ta: "Solo song" },
    star: { en: "⭐ Preferred songs", ta: "⭐ பிடிச்ச songs" },
    change_songs: { en: "Change a song", ta: "பாட்டை மாத்தணும்" },
    fee: { en: "How much is the fee?", ta: "Fee எவ்ளோ?" },
    payment: { en: "How do I pay?", ta: "எப்படி pay பண்றது?" },
    payment_pending: { en: "Payment still Pending", ta: "Payment இன்னும் Pending" },
    wallet: { en: "Wallet & refunds", ta: "Wallet & refund" },
    pairing: { en: "Who's my duet partner?", ta: "என் duet partner யாரு?" },
    event: { en: "Venue, date & time", ta: "இடம், தேதி, நேரம்" },
    parking: { en: "Parking", ta: "பார்க்கிங்" },
    food: { en: "Food & tea", ta: "சாப்பாடு & டீ" },
    dress_code: { en: "Dress code", ta: "Dress code" },
    seats: { en: "Seats left?", ta: "Seats இருக்கா?" },
    walk_in: { en: "Walk-in on the day", ta: "அன்னைக்கே join பண்ணலாமா?" },
    install: { en: "Install the app", ta: "App install பண்ண" },
    contact: { en: "Contact the team", ta: "Team-ஐ contact பண்ண" },
    gallery: { en: "Photos", ta: "Photos" },
    whoami: { en: "Who are you?", ta: "நீங்க யாரு?" },
    thanks: { en: "Thanks!", ta: "நன்றி!" },
    duplicate: { en: "\"Similar song exists\"", ta: "\"Similar song\" message" }
};
