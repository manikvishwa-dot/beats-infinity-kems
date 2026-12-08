// ==========================================================
// ASK MR.BRAIN - avatar: the Mr.Brain photo, cropped to the
// face for small round spots. `full` shows the whole artwork.
// While `talking` (typing), a soft ring pulses around it.
// ==========================================================

const FACE = "/mr-brain/mr-brain-face.jpg";
const FULL = "/mr-brain/mr-brain.jpg";

function BrainAvatar({ size = 48, talking = false, full = false }) {
    return (
        <span
            className={`mrb-avatar${talking ? " is-talking" : ""}${full ? " is-full" : ""}`}
            style={{ width: size, height: size }}
            aria-hidden="true"
        >
            <img src={full ? FULL : FACE} alt="" width={size} height={size} draggable="false" />
        </span>
    );
}

export default BrainAvatar;
