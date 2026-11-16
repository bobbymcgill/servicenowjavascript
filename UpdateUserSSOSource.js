var UpdateUserSSOSource = Class.create();
UpdateUserSSOSource.prototype = {
    SOURCES: {
        // NAMCK Prod
        'sso:ada359c7973e2950f638f727f053af54': {
            mckessondev: 'sso:d6bde49e1b914c90a3faddbcdd4bcbc2',
            mckessondev1: 'sso:f63ca59747ac2d1005b12422736d43fd',
            mckessontest: 'sso:daa7700e1b081c50d0c30e53cd4bcbda',
            mckessontest1: 'sso:f42e4d478789ed10cf0dc915dabb353a',
            mckessonQA: 'sso:9ebd15611b62c810a6a30e53cd4bcb46',
            mckessonsandbox: 'sso:7034829fc3d2fd50f9b7aa577a01315d',
            mckessontraining: 'sso:c9782eeb8748e9902914ff77cebb352d',
            mckessonstaging: 'sso:70a9c8311bb0ee507eca2176624bcb81'
        },
        // USON Prod
        'sso:a7090449870be510aa7f97183cbb3596': {
            mckessondev: 'sso:4f0b759187a899101fb80d47cebb3582',
            mckessondev1: 'sso:bd9939744706a918a6d28062736d43a2',
            mckessontest1: 'sso:fa92d2df87062d10cf0dc915dabb359c',
            mckessonQA: 'sso:b3a6b1291b3ced501545ff3f034bcb66',
            mckessonstaging: 'sso:ac3bc6758f981f50f493ad058ba5757b'
        },
        // SCRI Prod
        'sso:d22eca6f9331751098abbe027cba1026': {
            mckessondev1: 'sso:c1799b764774bd14a6d28062736d43f8',
            mckessontest: 'sso:df3d623d1b387110ddf28596624bcbc5',
            mckessontest1: 'sso:fb0540a747adf990d0038c98436d43a2'
        }
    },

    initialize: function () {},

    update: function () {
        var instanceName = gs.getProperty('instance_name');
        var userGR = this._getUsers();

        while (userGR.next()) {
            var ssoSource = this._getInstanceSSOSource(instanceName, userGR.sso_source.toString());

            if (ssoSource) {
                userGR.sso_source = ssoSource;
                userGR.update();
            }
        }
    },

    _getUsers: function () {
        var sources = Object.keys(this.SOURCES);
        var userGR = new GlideRecord('sys_user');
        userGR.addActiveQuery();
        userGR.addQuery('sso_source', 'IN', sources);
        userGR.query();

        return userGR;
    },

    _getInstanceSSOSource: function (instanceName, prodSSOSource) {
        return this.SOURCES[prodSSOSource][instanceName];
    },

    type: 'UpdateUserSSOSource'
};
