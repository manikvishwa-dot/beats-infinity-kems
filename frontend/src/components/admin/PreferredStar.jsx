import "./PreferredStar.css";

// Gold ★ next to the name of the singer who starred this song as
// one of their preferred songs
function PreferredStar({ show, name }) {

    if (!show) return null;

    const label = name ? `Preferred song of ${name}` : "Preferred song";

    return <span className="preferred-star" role="img" title={label} aria-label={label}>★</span>;

}

export default PreferredStar;
