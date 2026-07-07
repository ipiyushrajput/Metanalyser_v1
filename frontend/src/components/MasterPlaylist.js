import React from 'react';

const MasterPlaylist = ({ data }) => {
  const lineCount = data ? data.split('\n').filter(Boolean).length : 0;

  return (
    <div className="mstPlyCont">
      <div className="panel-label">
        Master Playlist
        {data && <span className="panel-label__meta">{lineCount} lines</span>}
      </div>
      {data
        ? <pre className='mstrDta'>{data}</pre>
        : <div className="empty-state">Waiting for master playlist…</div>
      }
    </div>
  );
};

export default MasterPlaylist;
