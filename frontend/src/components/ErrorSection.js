import React from 'react';

const ErrorSection = ({ variantData }) => {
  return (
    <div className="error-section">
      <h2>Errors</h2>
      <table>
        <thead>
          <tr>
            <th>Type</th>
            <th>Error Message</th>
          </tr>
        </thead>
        <tbody>
          {['origin', 'cdn', 'mediatailor', 'playback'].map((type) => (
            <tr key={type}>
              <td>{type.charAt(0).toUpperCase() + type.slice(1)}</td>
              <td>{variantData[type]?.error || 'No errors'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default ErrorSection;