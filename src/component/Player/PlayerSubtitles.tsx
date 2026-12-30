import { ThemedDropdown } from 'Component/ThemedDropdown';
import { useConfigContext } from 'Context/ConfigContext';
import type { DualCues } from 'Hooks/useDualSubtitles';
import { t } from 'i18n/translate';
import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useEvent, VideoPlayer } from 'react-native-video';
import { subtitleAt } from 'Util/Player/subtitles';

import { SUBTITLES_OFF } from './Player.config';
import type { PlayerComponentProps } from './Player.type';

type SelectorProps = Pick<PlayerComponentProps,
  'video' | 'selectedSubtitle' | 'secondSubtitle' | 'subtitleOverlayRef' | 'handleSubtitleChange' | 'closeOverlay'>;

export function SubtitleSelector({
  video, selectedSubtitle, secondSubtitle, subtitleOverlayRef, handleSubtitleChange, closeOverlay,
}: SelectorProps) {
  const { playerDualSubtitles } = useConfigContext();
  const [second, setSecond] = useState(false);
  const tracks = video.subtitles?.filter((s) => s.url) ?? [];
  const dual = playerDualSubtitles && (tracks.length > 1 || !!secondSubtitle);
  const selected = second ? secondSubtitle : selectedSubtitle;

  return (
    <ThemedDropdown
      asOverlay
      overlayRef={ subtitleOverlayRef }
      header={ second ? t('Second subtitles') : dual ? t('Main subtitles') : t('Subtitles') }
      value={ selected?.languageCode ?? SUBTITLES_OFF.value }
      data={ [
        ...(!second && dual ? [{
          value: '+',
          label: [t('Second subtitles'), secondSubtitle?.name ?? SUBTITLES_OFF.label].join(' · '),
        }] : []),
        SUBTITLES_OFF,
        ...tracks.filter((s) => !second || s.languageCode !== selectedSubtitle?.languageCode)
          .map((s) => ({ label: s.name, value: s.languageCode })),
      ] }
      onChange={ (item) => {
        if (item.value === '+') setSecond(true);
        else handleSubtitleChange(item, second);
      } }
      onClose={ () => {
        setSecond(false);
        closeOverlay();
      } }
    />
  );
}

const color = (argb: string) => argb.length === 9 ? `#${argb.slice(3)}${argb.slice(1, 3)}` : argb;

export function DualSubtitles({ player, cues }: { player: VideoPlayer; cues: DualCues }) {
  const config = useConfigContext();
  const { height } = useWindowDimensions();
  const [time, setTime] = useState(() => player.currentTime);
  useEvent(player, 'onProgress', ({ currentTime }) => setTime(currentTime));

  const custom = config.playerSubtitlesCustomStyle;
  const arrangement = config.playerSecondSubtitlesArrangement;
  const gap = height * config.playerSecondSubtitlesOffset;
  const bottom = height * (custom ? config.playerSubtitlesBottomOffset : 0.08);

  const line = (value: string, size: number, foreground: string, background: string, edge: string) => {
    if (!value) return null;

    const offset = edge === 'raised' ? -1 : edge === 'depressed' || edge === 'dropShadow' ? 1 : 0;

    return (
      <Text
        allowFontScaling={ false }
        style={ {
          fontSize: height * 0.0533 * size,
          color: color(foreground),
          backgroundColor: color(background),
          textAlign: 'center',
          textShadowColor: edge === 'none' ? 'transparent' : foreground === '#000000' ? '#FFFFFF' : '#000000',
          textShadowOffset: { width: offset, height: offset },
          textShadowRadius: edge === 'dropShadow' ? 4 : 2,
        } }
      >
        { value }
      </Text>
    );
  };

  const main = line(
    subtitleAt(cues.main, time), custom ? config.playerSubtitlesSizeScale : 1,
    custom ? config.playerSubtitlesColor : '#FFFFFF',
    custom ? config.playerSubtitlesBackgroundColor : '#FF000000',
    custom ? config.playerSubtitlesEdgeType : 'none',
  );
  const second = line(
    subtitleAt(cues.second, time), config.playerSecondSubtitlesSizeScale,
    config.playerSecondSubtitlesColor, config.playerSecondSubtitlesBackgroundColor,
    config.playerSecondSubtitlesEdgeType,
  );

  return (
    <View pointerEvents="none" nativeID="lumen-dual-subtitles" style={ StyleSheet.absoluteFill }>
      { arrangement === 'top' && <View style={ { alignItems: 'center', top: gap } }>{ second }</View> }
      <View style={ {
        position: 'absolute', left: '4%', right: '4%', bottom, alignItems: 'center', gap,
        flexDirection: arrangement === 'below' ? 'column-reverse' : 'column',
      } }
      >
        { arrangement !== 'top' && second }
        { main }
      </View>
    </View>
  );
}
