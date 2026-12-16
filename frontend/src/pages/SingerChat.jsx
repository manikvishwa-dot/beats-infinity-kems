import { Link } from "react-router-dom";

import ChatRooms from "../components/chat/ChatRooms";

import "./SingerChat.css";

// ==========================================================
// CHAT ROOMS - singer side (/singer-chat)
// ==========================================================

const readSingerId = () => {
    try {
        const singer = JSON.parse(localStorage.getItem("beatsInfinitySinger") || "null");
        return singer?.id || singer?.singer_id || null;
    }
    catch {
        return null;
    }
};

function SingerChat() {

    const singerId = readSingerId();

    return (

        <main className="singer-chat-page">

            <div className="singer-chat-top">
                <Link to="/singer-dashboard" className="singer-chat-back">← Dashboard</Link>
                <h1>💬 Chat Rooms</h1>
            </div>

            {singerId ? (
                <ChatRooms mode="singer" singerId={singerId} />
            ) : (
                <p className="singer-chat-login">
                    Please <Link to="/auth">log in</Link> to join the chat rooms.
                </p>
            )}

        </main>

    );

}

export default SingerChat;
