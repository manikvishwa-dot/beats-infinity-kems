import { BrowserRouter } from "react-router-dom";
import { Toaster } from "react-hot-toast";

import AppRoutes from "./routes/AppRoutes";
import MrBrainWidget from "./components/mrbrain/MrBrainWidget";

function App() {
    return (
        <BrowserRouter>

            <Toaster
                position="top-right"
                reverseOrder={false}
            />

            <AppRoutes />

            {/* Mr.Brain - singer help chatbot (hidden on admin pages) */}
            <MrBrainWidget />

        </BrowserRouter>
    );
}

export default App;