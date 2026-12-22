// ==========================================================
// BEATS INFINITY - WHAT EACH ADMIN SECTION'S EXCEL CONTAINS
// ==========================================================
//
// One function per section: takes the data the page has loaded
// and returns the workbook's sheets, [{ name, columns, rows }].
// Never name a sheet "History": Excel reserves it and refuses the file.
// Amounts and counts stay numbers so they can be totalled.
// ==========================================================

const col = (key, header, width) => ({ key, header, width });

const when = value => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime())
        ? date.toLocaleString("en-IN", {
            day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit"
        })
        : "";
};

const day = value => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime())
        ? date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
        : "";
};

const yesNo = value => (value ? "Yes" : "No");

// "Beats Kondattam 2" -> "beats-kondattam-2"
export const fileSlug = (name, fallback = "event") =>
    String(name || "").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || fallback;

// Label / value pairs
const summarySheet = (name, pairs) => ({
    name,
    columns: [col("label", "Item", 34), col("value", "Value", 30)],
    rows: pairs.map(([label, value]) => ({ label, value: value ?? "" }))
});


// ---------- Pairing -> Song Pairing ----------

export const songPoolSheets = data => {

    const totals = data.totals || {};

    const requestColumns = [
        col("title", "Song", 34),
        col("movie", "Movie / Album", 28),
        col("requested_by", "Picked By", 24),
        col("song_owner", "Original Singer", 24),
        col("starred_by", "Preferred (★) By", 30),
        col("requester_payment", "Picker's Payment", 18),
        col("status", "Status", 14),
        col("requested", "Requested", 24),
        col("decided_by", "Decided By", 24),
        col("decided", "Decided", 24)
    ];

    const withDates = row => ({
        ...row,
        starred_by: [
            row.requester_preferred && row.requested_by,
            row.owner_preferred && row.song_owner
        ].filter(Boolean).join(", "),
        requested: when(row.requested_at),
        decided: when(row.decided_at)
    });

    return [
        summarySheet("Summary", [
            ["Event", data.event?.name],
            ["Songs by male singers", totals.male_songs ?? 0],
            ["Songs by female singers", totals.female_songs ?? 0],
            ["Available for pairing", totals.available ?? 0],
            ["Awaiting approval", totals.awaiting ?? 0],
            ["Paired (all)", totals.paired ?? 0],
            ["Duplicate attempts", totals.duplicate_attempts ?? 0]
        ]),
        {
            name: "Song-wise",
            columns: [
                col("title", "Song", 34),
                col("movie", "Movie / Album", 28),
                col("singer_name", "Picked By", 24),
                col("gender", "Gender", 12),
                col("payment_status", "Payment", 16),
                col("status", "Status", 20),
                col("partner_name", "Partner", 24),
                col("starred_by", "Preferred (★) By", 30)
            ],
            rows: (data.songs || []).map(row => ({
                ...row,
                starred_by: [
                    row.preferred && row.singer_name,
                    row.partner_preferred && row.partner_name
                ].filter(Boolean).join(", ")
            }))
        },
        {
            name: "Singer-wise",
            columns: [
                col("singer_name", "Singer", 26),
                col("gender", "Gender", 12),
                col("payment_status", "Payment", 16),
                col("songs_picked", "Duets Picked", 14),
                col("pool_picks", "From Available Songs", 22),
                col("pool_limit", "Available Songs Limit", 22),
                col("awaiting", "Awaiting", 12),
                col("paired", "Paired", 12)
            ],
            rows: (data.singers || []).map(row => ({ ...row, pool_limit: row.pool_limit ?? data.limit }))
        },
        {
            name: "Awaiting approval",
            columns: requestColumns,
            rows: (data.awaiting || []).map(withDates)
        },
        { name: "All picks", columns: requestColumns, rows: (data.requests || []).map(withDates) },
        {
            name: "Duplicate attempts",
            columns: [
                col("at", "When", 24),
                col("singer_name", "Singer", 24),
                col("title", "Typed Song", 32),
                col("movie", "Typed Movie", 26),
                col("matched_title", "Matched Song", 32),
                col("matched_movie", "Matched Movie", 26),
                col("match_level", "Match", 14),
                col("result", "Outcome", 30)
            ],
            rows: (data.duplicate_attempts || []).map(row => ({
                ...row,
                at: when(row.created_at),
                result: row.outcome === "blocked" ? "Blocked" : "Check: singer says different"
            }))
        }
    ];

};


// ---------- Pairing -> To Review ----------

export const reviewSheets = suggestions => [
    {
        name: "Potential Matches",
        columns: [
            col("event_name", "Event", 26),
            col("male_singer_name", "Male Singer", 24),
            col("female_singer_name", "Female Singer", 24),
            col("song_title", "Song", 34),
            col("starred_by", "Preferred (★) By", 34)
        ],
        rows: (suggestions.potential_matches || []).map(row => ({
            ...row,
            starred_by: [
                row.male_preferred && row.male_singer_name,
                row.female_preferred && row.female_singer_name
            ].filter(Boolean).join(", ")
        }))
    },
    {
        name: "Solo Songs",
        columns: [
            col("singer_name", "Singer", 24),
            col("song_title", "Song", 34),
            col("movie", "Movie", 28),
            col("status", "Status", 20)
        ],
        rows: (suggestions.solo_songs || []).map(row => ({
            ...row,
            status: row.solo_status === "Approved" || row.solo_status === "Rejected"
                ? row.solo_status
                : "Awaiting approval"
        }))
    }
];


// ---------- Pairing -> Open Songs & Manual ----------

export const openSongSheets = (male, female) =>
    [["Male Singers", male], ["Female Singers", female]].map(([name, rows]) => ({
        name,
        columns: [
            col("event_name", "Event", 26),
            col("singer_name", "Singer", 24),
            col("song_title", "Song Without A Partner", 36),
            col("star", "Preferred (★)", 16)
        ],
        rows: rows.map(row => ({ ...row, star: yesNo(row.preferred) }))
    }));


// ---------- Registrations ----------

export const registrationSheets = singers => {

    const songCount = Math.max(6, ...singers.map(row => (row.songs || []).length));
    const songNumbers = Array.from({ length: songCount }, (_, index) => index);

    return [{
        name: "Registrations",
        columns: [
            col("event_name", "Event", 26),
            col("singer_name", "Singer Name", 24),
            col("gender", "Gender", 12),
            col("mobile_number", "Mobile Number", 18),
            ...songNumbers.map(index => col(`song_${index + 1}`, `Song ${index + 1}`, 28)),
            col("entry", "Entry Type", 14),
            col("status", "Payment Status", 26),
            col("payment_amount", "Amount (₹)", 14)
        ],
        rows: singers.map(row => ({
            ...row,
            ...Object.fromEntries(songNumbers.map(index => [`song_${index + 1}`, row.songs?.[index]?.title || ""])),
            entry: row.payment_type === "Walk-in" ? "Walk-in" : "Registration",
            payment_amount: Number(row.payment_amount || 0),
            status: row.payment_status === "Paid" && Number(row.payment_amount) === 0
                ? "Free entry"
                : ({ Pending: "Pending for Confirmation", Rejected: "Not Paid" }[row.payment_status] || row.payment_status)
        }))
    }];

};


// ---------- Songs -> picked by singers ----------

export const songPickSheets = rows => [{
    name: "Songs Picked",
    columns: [
        col("song_title", "Song", 36),
        col("singer_name", "Singer", 24),
        col("gender", "Gender", 12),
        col("event_name", "Event", 26),
        col("star", "Preferred (★)", 16),
        col("payment_status", "Payment", 16)
    ],
    rows: rows.map(row => ({ ...row, star: yesNo(row.preferred) }))
}];


// ---------- Events ----------

export const eventSheets = events => [{
    name: "Events",
    columns: [
        col("name", "Event", 32),
        col("date", "Date", 16),
        col("event_time", "Time", 12),
        col("venue", "Venue", 36),
        col("max_seats", "Maximum Seats", 16),
        col("filled_seats", "Filled Seats", 14),
        col("active", "Active", 10)
    ],
    rows: events.map(row => ({ ...row, date: day(row.event_date), active: yesNo(row.is_active) }))
}];


// ---------- Payments -> Singer wallets ----------

const WALLET_KIND = { Refund: "Refund", Applied: "Used", Released: "Returned" };

export const walletSheets = wallets => [
    {
        name: "Balances",
        columns: [
            col("singer_name", "Singer", 26),
            col("mobile_number", "Mobile Number", 18),
            col("balance", "Balance (₹)", 14)
        ],
        rows: wallets.map(row => ({ ...row, balance: Number(row.balance || 0) }))
    },
    {
        name: "Transactions",
        columns: [
            col("singer_name", "Singer", 26),
            col("date", "Date", 16),
            col("type", "Type", 14),
            col("amount", "Amount (₹)", 14),
            col("event_name", "Event", 26),
            col("reason", "Reason", 36),
            col("created_by", "By", 20)
        ],
        rows: wallets.flatMap(wallet => (wallet.transactions || []).map(row => ({
            ...row,
            singer_name: wallet.singer_name,
            date: day(row.created_at),
            type: WALLET_KIND[row.kind] || row.kind,
            amount: Number(row.amount || 0)
        })))
    }
];


// ---------- Journey ----------

export const journeySheets = (events, displayLimit) => [{
    name: "Journey",
    columns: [
        col("title", "Title", 32),
        col("month_label", "Month Badge", 20),
        col("date_label", "Date Text", 22),
        col("venue", "Venue", 36),
        col("sort_date", "Timeline Date", 16),
        col("shown", "On Homepage", 14),
        col("image_url", "Image Link", 50)
    ],
    rows: events.map((row, index) => ({ ...row, shown: yesNo(index < displayLimit) }))
}];


// ---------- Maggie ----------

// audits: [{ event, findings, summary }]
export const maggieSheets = audits => [
    {
        name: "Summary",
        columns: [
            col("event", "Event", 32),
            col("high", "High", 10),
            col("medium", "Medium", 10),
            col("low", "Low", 10),
            col("total", "Total Findings", 16)
        ],
        rows: audits.map(({ event, summary }) => ({
            event: event?.name,
            high: summary?.high || 0,
            medium: summary?.medium || 0,
            low: summary?.low || 0,
            total: summary?.total || 0
        }))
    },
    {
        name: "Findings",
        columns: [
            col("event", "Event", 32),
            col("severity", "Severity", 12),
            col("category", "Category", 26),
            col("message", "Finding", 80),
            col("suggestion", "Suggestion", 80)
        ],
        rows: audits.flatMap(({ event, findings }) =>
            ["high", "medium", "low"].flatMap(severity =>
                (findings || []).filter(row => row.severity === severity).map(row => ({
                    ...row,
                    event: event?.name,
                    category: String(row.category || "").replace(/-/g, " ")
                }))
            )
        )
    }
];


// ---------- Ask Mr.Brain ----------

export const brainSheets = questions => [{
    name: "Questions",
    columns: [
        col("asked", "Asked", 24),
        col("name", "Name", 24),
        col("mobile", "Mobile", 16),
        col("registered", "Registered Singer", 18),
        col("question", "Question", 70),
        col("page", "Page", 20),
        col("status", "Status", 14),
        col("admin_note", "Reply", 60),
        col("answered_by", "Answered By", 20),
        col("answered", "Answered", 24)
    ],
    rows: questions.map(row => ({
        ...row,
        asked: when(row.created_at),
        registered: yesNo(row.singer_id),
        answered: when(row.answered_at)
    }))
}];


// ---------- Singer Feedback ----------

export const feedbackSheets = notes => [{
    name: "Feedback",
    columns: [
        col("sent", "Sent", 24),
        col("singer_name", "Singer", 24),
        col("mobile", "Mobile", 16),
        col("category", "Type", 14),
        col("page", "About", 20),
        col("message", "Message", 70),
        col("status", "Status", 16),
        col("admin_reply", "Reply", 60),
        col("replied_by", "Replied By", 20),
        col("replied", "Replied", 24),
        col("seen", "Seen By Singer", 16)
    ],
    rows: notes.map(row => ({
        ...row,
        sent: when(row.created_at),
        replied: when(row.replied_at),
        seen: row.replied_at ? yesNo(row.seen_by_singer) : ""
    }))
}];


// ---------- Dashboard ----------

// events: the events ticked on the page; money: null unless a
// Super Admin is looking (admins never receive those figures)
export const dashboardSheets = ({ members, events, money }) => {

    const sheets = [
        {
            name: "Events",
            columns: [
                col("event_name", "Event", 32),
                col("date", "Date", 16),
                col("registered", "Registered", 13),
                col("max_seats", "Seats", 10),
                col("paid", "Paid", 10),
                col("free", "₹0 Entry", 11),
                col("pending", "Pending", 11),
                col("rejected", "Rejected", 11),
                col("walk_ins", "Walk-ins", 11),
                col("male", "Male", 10),
                col("female", "Female", 10),
                col("other", "Other", 10),
                col("first_timers", "First Timers", 13),
                col("returning", "Returning", 12),
                col("songs", "Songs", 10),
                col("pairings", "Pairings", 11)
            ],
            rows: events.map(row => ({ ...row, date: day(row.event_date) }))
        },
        summarySheet("Members", [
            ["Total members", members.total],
            ["Joined in the last 30 days", members.new_last_30_days],
            ["Male", members.gender.male],
            ["Female", members.gender.female],
            ["Other", members.gender.other],
            ["Not sung yet", members.engagement.never],
            ["Sang at 1 event", members.engagement.once],
            ["Sang at 2+ events", members.engagement.repeat]
        ]),
        {
            name: "New sign-ups",
            columns: [col("month", "Month", 14), col("count", "New Members", 16)],
            rows: members.monthly_signups || []
        },
        {
            name: "Loyal singers",
            columns: [col("singer_name", "Singer", 26), col("gender", "Gender", 12), col("events", "Events", 10)],
            rows: (members.top_singers || []).filter(row => row.events >= 2)
        }
    ];

    if (money) {
        sheets.push({
            name: "Money",
            columns: [
                col("event_name", "Event", 32),
                col("date", "Date", 16),
                col("revenue", "Revenue (₹)", 16),
                col("expenses", "Expenses (₹)", 16),
                col("balance", "Profit / Loss (₹)", 18),
                col("profit_margin_pct", "Margin %", 12)
            ],
            rows: money.map(row => ({ ...row, date: day(row.event_date) }))
        });
    }

    return sheets;

};


// ---------- Super Admin -> Finance ----------

export const financeSheets = (eventName, summary) => {

    const totals = summary?.summary || {};

    return [
        summarySheet("Summary", [
            ["Event", eventName],
            ["Total singers registered", totals.total_payment_count || 0],
            ["Paid", totals.paid_count || 0],
            ["Pending", totals.pending_count || 0],
            ["Rejected", totals.rejected_count || 0],
            ["Amount received (₹)", Number(totals.revenue || 0)],
            ["Total expenses (₹)", Number(totals.expense_total || 0)],
            ["Profit / Loss (₹)", Number(totals.balance || 0)]
        ]),
        {
            name: "Expenses",
            columns: [
                col("description", "Description", 40),
                col("category", "Category", 20),
                col("amount", "Amount (₹)", 14),
                col("date", "Date", 16)
            ],
            rows: (summary?.expenses || []).map(row => ({
                ...row,
                amount: Number(row.amount || 0),
                date: day(row.created_at)
            }))
        }
    ];

};
