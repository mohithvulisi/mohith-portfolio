// How a project came to be, told beat by beat. Used by the detail panel and the quick view.
export const Story = ({ story }) => (
  <div className="story">
    <p className="story__intro">{story.intro}</p>
    <ol className="story__beats">
      {story.beats.map((beat) => (
        <li key={beat.text}>
          {beat.art.startsWith("chimtu-") && <img src={`/assets/story/${beat.art}.webp`} alt="" loading="lazy" />}
          <p>
            {beat.time && <strong>{beat.time}</strong>}
            {beat.text}
          </p>
        </li>
      ))}
    </ol>
  </div>
);
