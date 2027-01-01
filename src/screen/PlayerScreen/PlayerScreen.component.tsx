import { Page } from 'Component/Page';
import { Player } from 'Component/Player';
import { PLAYER_SCREEN } from 'Navigation/navigationRoutes';
import RouterStore from 'Store/Router.store';
import { useEffect, useState } from 'react';
import { goBack } from 'Util/Navigation';

import { PlayerScreenComponentProps } from './PlayerScreen.type';

export const PlayerScreen = () => {
  const [session] = useState(() => RouterStore.popData(PLAYER_SCREEN) as PlayerScreenComponentProps | null);
  useEffect(() => {
    if (!session) goBack();
  }, [session]);
  if (!session) return null;
  const { video, film, voice, isOffline, quality } = session;

  return (
    <PlayerScreenComponent
      video={ video }
      film={ film }
      voice={ voice }
      isOffline={ isOffline }
      quality={ quality }
    />
  );
};

export function PlayerScreenComponent({ video, film, voice, isOffline, quality }: PlayerScreenComponentProps) {
  return (
    <Page
      fullscreen
      checkConnection={ false }
    >
      <Player
        video={ video }
        film={ film }
        voice={ voice }
        isOffline={ isOffline }
        quality={ quality }
      />
    </Page>
  );
}

export default PlayerScreen;
