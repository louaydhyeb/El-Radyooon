const { withGradleProperties } = require('expo/config-plugins');

const MEMORY = {
  // R8 runs out of memory on this app with the template's 2 GB heap and 512 MB metaspace.
  'org.gradle.jvmargs': '-Xmx4096m -XX:MaxMetaspaceSize=1024m',
  // Kotlin's own process would otherwise take as much again, too much for EAS's 16 GB machines.
  'kotlin.daemon.jvmargs': '-Xmx2048m -XX:MaxMetaspaceSize=1024m',
};

module.exports = (config) =>
  withGradleProperties(config, (gradle) => {
    gradle.modResults = gradle.modResults.filter((item) => !(item.key in MEMORY));
    for (const [key, value] of Object.entries(MEMORY)) {
      gradle.modResults.push({ type: 'property', key, value });
    }
    return gradle;
  });
