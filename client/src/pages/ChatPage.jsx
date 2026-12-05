import { useOutletContext } from 'react-router-dom';
import { KelelaChat } from '../components/KelelaChat.jsx';

export default function ChatPage() {
  const { openEmergency } = useOutletContext() || {};
  return (
    <div className="container-page max-w-4xl py-6 sm:py-10">
      <KelelaChat variant="page" openEmergency={openEmergency} />
    </div>
  );
}
