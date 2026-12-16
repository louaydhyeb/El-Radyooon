const { withGradleProperties } = require('expo/config-plugins');

/** R8 runs out of memory on this app with the template's 2 GB heap and 512 MB metaspace. */
module.exports = (config) =>
  withGradleProperties(config, (gradle) => {
    const key = 'org.gradle.jvmargs';
    gradle.modResults = gradle.modResults.filter((item) => item.key !== key);
    gradle.modResults.push({
      type: 'property',
      key,
      value: '-Xmx4096m -XX:MaxMetaspaceSize=1024m',
    });
    return gradle;
  });
