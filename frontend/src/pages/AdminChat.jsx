import AdminTopbar from "../components/admin/AdminTopbar";
import ChatRooms from "../components/chat/ChatRooms";

import "../styles/adminTheme.css";

// ==========================================================
// CHAT ROOMS - admin side (/admin/chat)
//
// Admins are the room hosts: they post in Announcements, and can
// pin, delete and mute in every room.
// ==========================================================

function AdminChat() {

    return (
        <div className="admin-shell">
            <AdminTopbar />

            <div className="admin-shell-content">
                <h1 className="admin-page-title">🗨️ Chat Rooms</h1>
                <p className="admin-page-subtitle">
                    You're a ⭐ Host in every room: post announcements, 📊 start polls and quizzes, 📌 pin, 🗑 delete, and 🔇 pause a singer's messages. Private chats stay private - hosts can't read other people's.
                </p>

                <ChatRooms mode="admin" />
            </div>
        </div>
    );

}

export default AdminChat;
