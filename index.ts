import 'react-native-gesture-handler';
import { registerRootComponent } from 'expo';
import { AppRegistry } from 'react-native';

import App from './App';
import { WIDGET_PLAY_TASK, widgetPlayTask } from './src/services/widgetPlayTask';

registerRootComponent(App);
AppRegistry.registerHeadlessTask(WIDGET_PLAY_TASK, () => widgetPlayTask);
