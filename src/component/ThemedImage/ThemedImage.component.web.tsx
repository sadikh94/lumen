import { Image } from 'expo-image';
import { useThemedStyles } from 'Hooks/useThemedStyles';
import { View } from 'react-native';

import { componentStyles } from './ThemedImage.style';
import { ThemedImageProps } from './ThemedImage.type';
import { useSiteImage } from './useSiteImage';

export const ThemedImageComponent = ({
  src,
  style,
  blurRadius,
  transition = 250,
  cachePolicy,
  resizeMode = 'cover',
  onLoadStart,
  onProgress,
  onLoad,
  onLoadEnd,
}: ThemedImageProps) => {
  const styles = useThemedStyles(componentStyles);
  const image = useSiteImage(src, onLoad);

  return (
    <View style={ [styles.container, style] }>
      <Image
        style={ styles.image }
        key={ typeof image.source === 'string' ? image.source : image.source.uri }
        source={ image.source }
        onError={ image.onError }
        transition={ transition }
        recyclingKey={ src }
        blurRadius={ blurRadius }
        cachePolicy={ cachePolicy }
        contentFit={ resizeMode }
        onLoadStart={ onLoadStart }
        onProgress={ onProgress }
        onLoad={ image.onLoad }
        onLoadEnd={ onLoadEnd }
      />
    </View>
  );
};

export default ThemedImageComponent;
