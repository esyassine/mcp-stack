// Comprueba las tres carpetas. Necesita un agente con Docker y el plugin Docker Pipeline.
pipeline {
  agent {
    docker { image 'node:24-alpine' }
  }
  options {
    timeout(time: 20, unit: 'MINUTES')
  }
  environment {
    HOME = "${WORKSPACE}" // el usuario del contenedor no puede escribir en el suyo
  }
  stages {
    stage('mcp-server') {
      steps {
        dir('mcp-server') { sh 'npm ci && npm run typecheck && npm test && npm run build' }
      }
    }
    stage('server') {
      steps {
        dir('server') { sh 'npm ci && npm run typecheck && npm test && npm run build' }
      }
    }
    stage('web') {
      steps {
        dir('web') { sh 'npm ci && npm test && npm run build' } // build ya comprueba los tipos
      }
    }
  }
}
