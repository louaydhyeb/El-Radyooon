const { withProjectBuildGradle } = require('expo/config-plugins');

/**
 * One of Skia's C++ files takes almost 4 GB to compile and two others 2.5 GB each. Compiled
 * together, for several processors at once, they get the build killed on EAS's 16 GB servers.
 * There, C++ libraries are built one at a time, and Skia's files one by one.
 */
const GRADLE = `
// Added by plugins/with-eas-native-memory.js
abstract class NativeBuildLimit implements org.gradle.api.services.BuildService<org.gradle.api.services.BuildServiceParameters.None> {}

def nativeBuildLimit = gradle.sharedServices.registerIfAbsent('nativeBuildLimit', NativeBuildLimit) {
  maxParallelUsages = 1
}

subprojects { project ->
  project.tasks.configureEach { task ->
    if (task.name.startsWith('buildCMake')) {
      task.usesService(nativeBuildLimit)
    }
  }
  if (project.name == 'shopify_react-native-skia') {
    project.pluginManager.withPlugin('com.android.library') {
      project.android.defaultConfig.externalNativeBuild.cmake.arguments(
        '-DCMAKE_JOB_POOLS=compile=1',
        '-DCMAKE_JOB_POOL_COMPILE=compile'
      )
    }
  }
}
`;

module.exports = (config) => {
  // "eas build --local" sets another value: a computer with more memory needs no limit.
  if (process.env.EAS_BUILD_RUNNER !== 'eas-build') {
    return config;
  }
  return withProjectBuildGradle(config, (gradle) => {
    if (!gradle.modResults.contents.includes('NativeBuildLimit')) {
      gradle.modResults.contents += GRADLE;
    }
    return gradle;
  });
};
