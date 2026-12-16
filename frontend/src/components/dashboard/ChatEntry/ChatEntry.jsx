import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { getChatUnread } from "../../../services/chatService";

import "./ChatEntry.css";

// ==========================================================
// "Chat Rooms" button on the singer dashboard, with the number
// of unread messages - checked once when the dashboard opens.
// ==========================================================

function ChatEntry({ singerId }) {

    const [unread, setUnread] = useState(0);

    useEffect(() => {
        if (!singerId) return undefined;
        let alive = true;
        getChatUnread(singerId).then(total => { if (alive) setUnread(total); });
        return () => { alive = false; };
    }, [singerId]);

    if (!singerId) return null;

    return (
        <Link to="/singer-chat" className="chat-entry">
            <span className="chat-entry-icon" aria-hidden="true">💬</span>
            <span className="chat-entry-text">
                <b>Chat Rooms</b>
                <small>Event updates, General Chat and Announcements</small>
            </span>
            {unread > 0 && (
                <span className="chat-entry-unread" aria-label={`${unread} unread messages`}>
                    {unread > 99 ? "99+" : unread} new
                </span>
            )}
            <span className="chat-entry-arrow" aria-hidden="true">→</span>
        </Link>
    );

}

export default ChatEntry;
