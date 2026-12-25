// Android can start the app without a screen to run a background task, and then nothing under
// app/ is loaded. Tasks therefore have to be defined here.
import './src/library/backgroundTask';
import 'expo-router/entry';
